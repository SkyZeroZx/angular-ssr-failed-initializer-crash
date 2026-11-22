import { pathToFileURL } from 'node:url';
import { root } from '../scripts/lib/lab.mjs';
import { run, save, PORTS, VARIANTS } from './fuzz.mjs';

/**
 * The cookie case of suite-cookie.mjs with no app initializer. The call that carries the visitor's
 * cookies is a component's `subscribe()` with no error callback (src/app/pages/noinit.ts, /sub/42),
 * made through the same interceptor. nginx with stock header limits sits in front of the server
 * and in front of the API, as in suite-cookie.mjs.
 */
const env = { NG_ALLOWED_HOSTS: 'localhost,127.0.0.1' };
Object.assign(VARIANTS, {
  'noinit-commonengine-zone': { args: ['dist/legacy-noinit/server/server.mjs'], env },
  'noinit-zone-sentry': {
    args: ['--import', './scripts/preload/sentry.mjs', 'dist/noinit-zone/server/server.mjs'],
    env,
  },
  'noinit-zoneless': { args: ['dist/noinit/server/server.mjs'], env },
  'noinit-zoneless-exit': {
    args: ['--import', './scripts/preload/exit-on-uncaught.mjs', 'dist/noinit/server/server.mjs'],
    env,
  },
});

const big = (n) => 'a'.repeat(n);
const C = (id, cookies, note) => ({
  id,
  port: PORTS.edgeHttpHost,
  headers: [
    ['Host', `localhost:${PORTS.edgeHttpHost}`],
    ['Accept', 'text/html'],
    ...cookies.map((c) => ['Cookie', c]),
  ],
  note,
  target: '/sub/42',
});

const cases = [
  C('no-cookie', [], 'control'),
  C('one-5kb', [`s=${big(5000)}`], 'one 5 KB line: passes the front door and the API'),
  C('one-9kb', [`s=${big(9000)}`], 'one 9 KB line: refused by the front door'),
  C(
    'two-5kb',
    [`a=${big(5000)}`, `b=${big(5000)}`],
    'TWO 5 KB lines: each passes, joined they do not',
  ),
  C('no-cookie-after', [], 'control, after'),
];

// Same scrubbing as scripts/ladder.mjs: the absolute location of this checkout names the local user.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rootForms = [
  [pathToFileURL(root).href, 'file:///<root>'],
  [root, '<root>'],
  [root.replaceAll('\\', '/'), '<root>'],
].map(([form, to]) => [new RegExp(escapeRe(form), 'gi'), to]);
const scrub = (value) => {
  if (typeof value === 'string') return rootForms.reduce((t, [re, to]) => t.replace(re, to), value);
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrub(v)]));
  }
  return value;
};

console.log('suite: two 5 KB cookies, no initializer, the call is a component subscribe()\n');
const results = {};
for (const name of [
  'noinit-commonengine-zone',
  'noinit-zone-sentry',
  'noinit-zoneless',
  'noinit-zoneless-exit',
]) {
  console.log(`[${name}]`);
  results[name] = await run(name, cases);
}
save('cookie-noinit', scrub(results));
