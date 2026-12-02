import { Router } from 'express';
import { requireAdmin } from './auth.js';
import { rateLimit } from './security.js';
import { saveImage, sniff } from './uploads.js';

/**
 * Company lookup for the Work Experience form.
 *  - GET  /api/companies/search?q=  suggestions from Wikidata + Clearbit autocomplete
 *  - POST /api/companies/logo       download the chosen company's logo into /uploads
 * Both are admin-only: they exist to fill in the profile, not as a public proxy.
 * No API keys needed. Logo URLs are always built here from a validated domain or
 * Wikimedia file name, never taken from the client, so this can't fetch arbitrary URLs.
 */

const UA = 'DevX-Portfolio/0.1 (self-hosted portfolio; company lookup)';
const TIMEOUT_MS = 6000;
const MAX_LOGO_BYTES = 1024 * 1024;
const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const COMMONS_FILE = /^[^/\\#?]{1,240}\.(svg|png|jpe?g|gif|webp)$/i;

const router = Router();

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res.json();
}

const domainOf = (website) => {
  try {
    const u = new URL(website);
    return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '').toLowerCase() : '';
  } catch {
    return '';
  }
};
const faviconUrl = (domain) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
const commonsUrl = (file, width = 256) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${width}`;

/** Organisations on Wikidata: description, website, logo and industry. */
async function searchWikidata(q) {
  const api = 'https://www.wikidata.org/w/api.php?format=json&origin=*';
  const found = await getJson(`${api}&action=wbsearchentities&type=item&language=en&uselang=en&limit=7&search=${encodeURIComponent(q)}`);
  const ids = (found.search || []).map((s) => s.id);
  if (!ids.length) return [];
  const { entities = {} } = await getJson(`${api}&action=wbgetentities&props=claims|labels|descriptions&languages=en&ids=${ids.join('|')}`);
  const value = (e, p) => e.claims?.[p]?.find((c) => c.rank !== 'deprecated')?.mainsnak?.datavalue?.value;

  const items = ids
    .map((id) => entities[id])
    .filter(Boolean)
    .map((e) => ({
      name: e.labels?.en?.value || '',
      description: e.descriptions?.en?.value || '',
      website: typeof value(e, 'P856') === 'string' ? value(e, 'P856') : '',
      commonsFile: typeof value(e, 'P154') === 'string' ? value(e, 'P154') : '',
      industryId: value(e, 'P452')?.id,
      // Only keep things that look like organisations (have a site, logo, industry or HQ).
      isOrg: Boolean(value(e, 'P856') || value(e, 'P154') || value(e, 'P452') || value(e, 'P159')),
    }))
    .filter((i) => i.name && i.isOrg);

  // One extra call to turn industry ids into labels.
  const industryIds = [...new Set(items.map((i) => i.industryId).filter(Boolean))];
  let labels = {};
  if (industryIds.length) {
    const res = await getJson(`${api}&action=wbgetentities&props=labels&languages=en&ids=${industryIds.join('|')}`).catch(() => ({}));
    labels = Object.fromEntries(Object.entries(res.entities || {}).map(([id, e]) => [id, e.labels?.en?.value || '']));
  }
  return items.map(({ industryId, isOrg, ...i }) => ({ ...i, industry: labels[industryId] || '' }));
}

/** Clearbit's free autocomplete: good coverage of startups; gives name + domain. */
async function searchClearbit(q) {
  const list = await getJson(`https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(q)}`);
  return (Array.isArray(list) ? list : [])
    .filter((c) => typeof c?.name === 'string' && DOMAIN.test(c?.domain || ''))
    .slice(0, 5)
    .map((c) => ({ name: c.name, domain: c.domain.toLowerCase() }));
}

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function merge(q, wiki, clearbit) {
  const byName = new Map(clearbit.map((c) => [norm(c.name), c]));
  const used = new Set();
  const out = wiki.map((w) => {
    const cb = byName.get(norm(w.name));
    if (cb) used.add(cb.domain);
    const domain = cb?.domain || domainOf(w.website);
    return {
      name: w.name,
      description: w.description.slice(0, 200),
      industry: w.industry.slice(0, 60),
      domain,
      website: w.website || (domain ? `https://${domain}` : ''),
      commonsFile: COMMONS_FILE.test(w.commonsFile) ? w.commonsFile : '',
    };
  });
  for (const c of clearbit) {
    if (used.has(c.domain) || out.some((o) => o.domain === c.domain)) continue;
    out.push({ name: c.name, description: '', industry: '', domain: c.domain, website: `https://${c.domain}`, commonsFile: '' });
  }
  const key = norm(q);
  return out
    .filter((o) => o.domain || o.commonsFile) // nothing to show otherwise
    .sort((a, b) => (norm(b.name) === key) - (norm(a.name) === key))
    .slice(0, 6)
    .map((o) => ({ ...o, logo: o.domain ? faviconUrl(o.domain) : commonsUrl(o.commonsFile, 128) }));
}

const cache = new Map(); // query -> { at, results }
const CACHE_MS = 10 * 60e3;

const lookupLimit = rateLimit({ name: 'company-lookup', windowMs: 60e3, max: 60 });

router.get('/companies/search', lookupLimit, requireAdmin, async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  if (q.length < 2) return res.json({ results: [] });
  const hit = cache.get(q.toLowerCase());
  if (hit && Date.now() - hit.at < CACHE_MS) return res.json({ results: hit.results });

  const [wiki, clearbit] = await Promise.allSettled([searchWikidata(q), searchClearbit(q)]);
  if (wiki.status === 'rejected' && clearbit.status === 'rejected') {
    console.warn(`[companies] lookup failed: ${wiki.reason?.message}; ${clearbit.reason?.message}`);
    return res.status(502).json({ error: 'Company lookup is unavailable right now. You can still type the details yourself.' });
  }
  const results = merge(q, wiki.value || [], clearbit.value || []);
  if (cache.size > 200) cache.clear();
  cache.set(q.toLowerCase(), { at: Date.now(), results });
  res.json({ results });
});

/** Download an image (≤1 MB, real JPEG/PNG/GIF/WebP only). */
async function fetchImage(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) return null; // Google answers 404 (with a generic globe) when it has no icon
  if (Number(res.headers.get('content-length')) > MAX_LOGO_BYTES) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_LOGO_BYTES) return null;
  const ext = sniff(buf);
  return ext ? { buf, ext } : null;
}

/** PNG width from the IHDR chunk; favicons are usually PNG. */
const pngWidth = (img) => (img?.ext === 'png' && img.buf.length > 24 ? img.buf.readUInt32BE(16) : Infinity);

router.post('/companies/logo', lookupLimit, requireAdmin, async (req, res) => {
  const domain = String(req.body?.domain || '').toLowerCase();
  const commonsFile = String(req.body?.commonsFile || '');
  if (domain && !DOMAIN.test(domain)) return res.status(400).json({ error: 'That is not a valid domain' });
  if (commonsFile && !COMMONS_FILE.test(commonsFile)) return res.status(400).json({ error: 'Invalid logo file' });
  if (!domain && !commonsFile) return res.status(400).json({ error: 'Send a domain or commonsFile' });

  try {
    // Prefer the site icon (square, fits the avatar). Fall back to the Wikimedia
    // logo when there's no icon or it is a tiny 16/32px one.
    let img = domain ? await fetchImage(faviconUrl(domain)).catch(() => null) : null;
    if (commonsFile && (!img || pngWidth(img) < 48)) {
      img = (await fetchImage(commonsUrl(commonsFile)).catch(() => null)) || img;
    }
    if (!img) return res.status(404).json({ error: 'No logo found for this company' });
    res.status(201).json({ url: await saveImage(img.buf, img.ext) });
  } catch (err) {
    console.warn(`[companies] logo download failed: ${err.message}`);
    res.status(502).json({ error: 'Could not download the logo' });
  }
});

export default router;
