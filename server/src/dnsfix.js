import dns from 'node:dns';

/**
 * `mongodb+srv://` addresses (MongoDB Atlas) need a DNS "SRV" lookup. Some
 * Windows setups point Node at a local DNS address (127.0.0.1) that doesn't
 * answer, so the lookup fails with `querySrv ECONNREFUSED`. When that's the
 * case, use public DNS (Cloudflare, Google) instead. No effect on hosts like
 * Render whose DNS works.
 */
export async function ensureSrvDns(uri = '') {
  if (!uri.startsWith('mongodb+srv://')) return;
  const host = `_mongodb._tcp.${uri.replace(/^mongodb\+srv:\/\/([^@/]*@)?/, '').split(/[/?]/)[0]}`;
  const works = await new Promise((resolve) => dns.resolveSrv(host, (err) => resolve(!err)));
  if (works) return;
  dns.setServers(['1.1.1.1', '8.8.8.8']);
  console.log('[db] system DNS could not look up the MongoDB Atlas address; using public DNS (1.1.1.1, 8.8.8.8).');
}
