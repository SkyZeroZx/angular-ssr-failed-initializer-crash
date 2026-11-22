import { run, save, PORTS } from './fuzz.mjs';

// NG_ALLOWED_HOSTS=localhost only. 127.0.0.1 is NOT on the list: a request naming it is refused
// with a clean 500 (control). The question is whether a redirect reaches it anyway.
const c = (id, host, note) => ({
  id,
  headers: [['Host', host], ['Accept', 'text/html']],
  note,
  target: '/products/42',
});

const cases = [
  c('control-direct-127', `127.0.0.1:${PORTS.admin}`, 'naming 127.0.0.1 directly: not on the allow-list'),
  c('control-direct-localhost', `localhost:${PORTS.admin}`, 'naming localhost: on the list'),
  c('redirect-to-403', `localhost:${PORTS.redirectToErr}`, 'allowed origin 302s to 127.0.0.1:4500'),
  c('redirect-to-200', `localhost:${PORTS.redirectToOk}`, 'allowed origin 302s to 127.0.0.1:4502'),
];

console.log('suite: is the allow-list re-checked after a redirect? (CommonEngine, NG_ALLOWED_HOSTS=localhost)\n');
const legacy = await run('legacy-tight', cases);
console.log('\nsame four on the Fastify server file, to read what comes back to the visitor');
const fastify = await run('fastify-tight', cases);
save('redirect-escape', { legacy, fastify });

console.log('\n--- bodies returned to the visitor (Fastify) ---');
for (const r of fastify) console.log(`${r.id.padEnd(26)} ${r.client}  ${r.body.slice(0, 220).replace(/\s+/g, ' ')}`);
