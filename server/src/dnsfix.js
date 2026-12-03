import dns from 'node:dns';

/**
 * `mongodb+srv://` addresses (MongoDB Atlas) need two DNS lookups: SRV (the
 * server list) and TXT (connection options). Some networks break these: Node may
 * be pointed at a local DNS (127.0.0.1) that doesn't answer, or TXT replies are
 * dropped (`queryTxt ETIMEOUT`). resolveMongoUri() checks both and, only when
 * needed, turns the address into an equivalent standard `mongodb://` address
 * listing the servers directly, so the driver doesn't have to look anything up.
 * Where DNS works (e.g. Render) the address is returned unchanged.
 */

const PUBLIC_DNS = ['1.1.1.1', '8.8.8.8', '9.9.9.9'];

function resolver(servers) {
  const r = new dns.promises.Resolver({ timeout: 3000, tries: 2 });
  if (servers) r.setServers(servers);
  return r;
}

async function lookups(host, servers) {
  const r = resolver(servers);
  const [srv, txt] = await Promise.allSettled([r.resolveSrv(`_mongodb._tcp.${host}`), r.resolveTxt(host)]);
  return { srv: srv.status === 'fulfilled' ? srv.value : null, txt: txt.status === 'fulfilled' ? txt.value : null };
}

export async function resolveMongoUri(uri = '') {
  const m = uri.match(/^mongodb\+srv:\/\/(?:([^@/]*)@)?([^/?]+)(\/[^?]*)?(?:\?(.*))?$/);
  if (!m) return uri;
  const [, creds, host, path = '/', query = ''] = m;

  const system = await lookups(host);
  if (system.srv && system.txt) return uri; // DNS works: let the driver do it normally

  const pub = system.srv ? system : await lookups(host, PUBLIC_DNS);
  const srv = system.srv || pub.srv;
  if (!srv?.length) {
    throw new Error(`Could not look up the MongoDB servers for ${host} (DNS). Check your internet connection.`);
  }
  const txt = system.txt || pub.txt || (await lookups(host, PUBLIC_DNS)).txt;

  // TXT normally holds "authSource=admin&replicaSet=…". Atlas always uses
  // authSource=admin; the replica set is discovered automatically if TXT is unavailable.
  const params = new URLSearchParams(txt ? txt.map((r) => r.join('')).join('&') : 'authSource=admin');
  for (const [k, v] of new URLSearchParams(query)) params.set(k, v);
  if (!params.has('tls') && !params.has('ssl')) params.set('tls', 'true'); // +srv implies TLS

  const hosts = srv.map((s) => `${s.name}:${s.port}`).join(',');
  console.log(`[db] DNS lookup for ${host} is unreliable on this network; connecting to its ${srv.length} servers directly.`);
  return `mongodb://${creds ? `${creds}@` : ''}${hosts}${path}?${params}`;
}
