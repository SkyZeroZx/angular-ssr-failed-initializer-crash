import { run, save, PORTS } from './fuzz.mjs';

/**
 * The visitor sends cookies. The application forwards them to its API, as a
 * server-rendered page for a signed-in visitor has to. nginx accepts header lines up to 8 KB on
 * both sides; Node joins repeated Cookie lines into one value, so two lines that each pass the
 * front door arrive at the API as one line that does not.
 *
 * No session, no valid token, no account: the bytes are what matters.
 */
const big = (n) => 'a'.repeat(n);
const C = (id, cookies, note) => ({
  id,
  port: PORTS.edgeHttpHost,
  headers: [['Host', `localhost:${PORTS.edgeHttpHost}`], ['Accept', 'text/html'], ...cookies.map((c) => ['Cookie', c])],
  note,
  target: '/products/42',
});

const cases = [
  C('no-cookie', [], 'control'),
  C('one-5kb', [`s=${big(5000)}`], 'one 5 KB line: passes the front door and the API'),
  C('one-9kb', [`s=${big(9000)}`], 'one 9 KB line: refused by the front door'),
  C('two-5kb', [`a=${big(5000)}`, `b=${big(5000)}`], 'TWO 5 KB lines: each passes, joined they do not'),
  C('three-3kb', [`a=${big(3000)}`, `b=${big(3000)}`, `c=${big(3000)}`], 'three 3 KB lines'),
  C('no-cookie-after', [], 'control, after'),
];

console.log('suite: a big cookie, through nginx on both sides\n');
console.log('[fastify-cookie] what the API answered, read from what comes back to the visitor');
const fastify = await run('fastify-cookie', cases);
for (const r of fastify) {
  const m = /"status":(\d+)[\s\S]*?"message":"([^"]{0,90})/.exec(r.body);
  console.log(`    ${r.id.padEnd(16)} api=${m ? m[1] : '-'} ${m ? m[2] : r.body.slice(0, 60).replace(/\s+/g, ' ')}`);
}
console.log('\n[zone-cookie-sentry] the same requests on the generated server with zone.js and Sentry');
const lethal = await run('zone-cookie-sentry', cases);
save('cookie', { fastify, lethal });
