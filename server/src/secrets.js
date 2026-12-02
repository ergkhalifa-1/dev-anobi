// `npm run secrets`: put strong random JWT_SECRET and MFA_ENCRYPTION_KEY values
// into server/.env when they are missing, short or placeholders. Values are
// written straight to the file and never printed.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ENV = fileURLToPath(new URL('../.env', import.meta.url));
const weak = (v) => !v || v.length < 32 || /change-me|your-|example/i.test(v) || new Set(v).size < 10;

let text = existsSync(ENV) ? readFileSync(ENV, 'utf8') : '';
const changed = [];
for (const name of ['JWT_SECRET', 'MFA_ENCRYPTION_KEY']) {
  const line = new RegExp(`^${name}=(.*)$`, 'm');
  const current = text.match(line)?.[1]?.trim().replace(/^["']|["']$/g, '');
  if (!weak(current)) continue;
  const value = randomBytes(48).toString('base64url'); // 64 characters
  text = line.test(text) ? text.replace(line, `${name}=${value}`) : `${text.replace(/\n?$/, '\n')}${name}=${value}\n`;
  changed.push(name);
}
if (changed.length) {
  writeFileSync(ENV, text, { mode: 0o600 });
  console.log(`Generated new ${changed.join(' and ')} in server/.env.`);
  if (changed.includes('JWT_SECRET')) console.log('Existing admin sessions are signed out; sign in again.');
  if (changed.includes('MFA_ENCRYPTION_KEY') && /MFA_ENCRYPTION_KEY/.test(text)) {
    console.log('Keep MFA_ENCRYPTION_KEY safe and unchanged: two-factor secrets are encrypted with it.');
  }
} else {
  console.log('JWT_SECRET and MFA_ENCRYPTION_KEY are already strong. Nothing changed.');
}
