import { run, save, PORTS } from './fuzz.mjs';

/**
 * allowedHosts: ['*']. The CommonEngine constructor defaults to an empty set, which refuses every
 * request, so '*' is what an operator reaches for to make the server answer at all. @angular/ssr
 * prints a warning for it that points at the SSRF section of the security guide. This measures
 * what '*' actually costs.
 */
const c = (id, host, note) => ({
  id,
  headers: [['Host', host], ['Accept', 'text/html']],
  note,
  target: '/products/42',
});

const cases = [
  c('star-admin', `127.0.0.1:${PORTS.admin}`, 'any host, any port'),
  c('star-tls', `127.0.0.1:${PORTS.tls}`, 'the TLS port'),
  c('star-ok', `127.0.0.1:${PORTS.ok}`, 'a service that answers 200 (control)'),
  c('star-evil', `evil.test:${PORTS.admin}`, 'a name that does not resolve'),
];

console.log('suite: allowedHosts ["*"]\n');
console.log('[legacy-star] CommonEngine');
const legacy = await run('legacy-star', cases);
console.log('\n[fastify-star] same requests, Fastify server file: what the visitor reads back');
const fastify = await run('fastify-star', cases);
save('allowed-star', { legacy, fastify });
for (const r of fastify) {
  console.log(`${r.id.padEnd(14)} ${r.client.padEnd(10)} flag=${/LAB-FLAG-\d+/.test(r.body)} ${r.body.slice(0, 160).replace(/\s+/g, ' ')}`);
}
