import { run, save, PORTS } from './fuzz.mjs';

/**
 * Reachability sweep. Run on the Fastify server file, which does not exit, so hundreds of cases
 * cost no restarts. For each case the question is only: where did the server's own bootstrap
 * call go? Ground truth is the target nginx log, not the server's message.
 */
const NAMES = [
  'localhost', 'LOCALHOST', 'LocalHost', 'localhost.', 'localhost..', '.localhost',
  '127.0.0.1', '127.1', '127.0.0.001', '0x7f.1', '[::1]', '2130706433',
  'user@localhost', 'user:pw@localhost', 'localhost#', 'localhost?', 'localhost/x',
  'localhost%00', 'localhost\t', 'localhost ', ' localhost', 'localhost\\x',
  'evil.test', 'localhost.evil.test', 'evil.test#localhost', 'evil.test@localhost',
];
const PORTLIST = [
  '', `:${PORTS.admin}`, `:0${PORTS.admin}`, `:00${PORTS.admin}`, `: ${PORTS.admin}`,
  `:${PORTS.tls}`, `:${PORTS.redirectToErr}`, `:${PORTS.ok}`, ':80', ':443', ':0', ':65535',
  ':4500/', ':4500#', ':4500?', ':+4500', ':4500:4500',
];
const TARGETS = [
  '/products/42',
  '//127.0.0.1:4500/x',
  '/..%2f..%2fproducts/42',
  'http://127.0.0.1:4500/absolute-form',
  '/products/42?x=1',
];

const cases = [];
for (const n of NAMES) {
  for (const p of PORTLIST) {
    cases.push({
      id: `h:${n}${p}`,
      headers: [['Host', `${n}${p}`], ['Accept', 'text/html']],
      target: '/products/42',
      note: 'Host grammar',
    });
  }
}
for (const t of TARGETS) {
  cases.push({
    id: `t:${t}`,
    headers: [['Host', 'localhost'], ['Accept', 'text/html']],
    target: t,
    note: 'request-target grammar',
  });
}

console.log(`suite: ${cases.length} Host / request-target values, Fastify server file, NG_ALLOWED_HOSTS=localhost\n`);
const results = await run('fastify-tight', cases, { quiet: true });

const reached = results.filter((r) => r.outboundHits.length);
const offlist = reached.filter((r) => r.outboundHits.some((h) => h.host && !h.host.startsWith('localhost')));
const leaked = results.filter((r) => /LAB-FLAG-\d+/.test(r.body));

console.log(`cases                         ${results.length}`);
console.log(`reached an internal target    ${reached.length}`);
console.log(`  of those, off the allow-list ${offlist.length}`);
console.log(`leaked an internal body        ${leaked.length}`);
console.log('\nevery value that steered the outbound call:');
for (const r of reached) {
  console.log(`  ${r.id.padEnd(28)} -> ${r.outboundHits.map((h) => `${h.host}${h.uri}(${h.status})`).join(' -> ')}`);
}
save('grammar-fastify', results);
