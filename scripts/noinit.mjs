// The same failing call as the ladder, made anywhere but an app initializer: from a component
// (subscribe() with no error callback, or an async ngOnInit that awaits it), from a route resolver,
// and from a component whose relative URL is steered by the port in Host. The cookie interceptor
// is still in place, so each of those calls carries the visitor's Cookie header.
//
//   node scripts/noinit.mjs
//
// Every request goes to 127.0.0.1. Results are printed and written to evidence/<platform>/noinit.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import os from 'node:os';
import {
  API_PORT,
  SSR_PORT,
  api,
  describe,
  exitsWithin,
  get,
  root,
  startNode,
  stop,
  waitForPort,
} from './lib/lab.mjs';

const preload = (file) => ['--import', pathToFileURL(join(root, 'scripts', 'preload', file)).href];

// Same scrubbing as ladder.mjs: the absolute location of this checkout names the local user.
const rootForms = [
  [pathToFileURL(root).href, 'file:///<root>'],
  [root, '<root>'],
  [root.replaceAll('\\', '/'), '<root>'],
];
const scrub = (line) => rootForms.reduce((text, [form, to]) => text.replaceAll(form, to), line);

// The servers of L5, L4, L1 and L3, plus the zoneless one with Sentry (C4), built without the
// initializer (configurations `noinit` and `noinit-zone`, and `build-legacy:noinit`).
const SHAPES = [
  {
    id: 'commonengine-zone',
    title: 'CommonEngine, no outputMode, zone.js first (the L5 server)',
    server: 'dist/legacy-noinit/server/server.mjs',
  },
  {
    id: 'template-zone-sentry',
    title: 'Current template with zone.js, plus Sentry (the L4 server)',
    server: 'dist/noinit-zone/server/server.mjs',
    nodeArgs: preload('sentry.mjs'),
  },
  {
    id: 'template-zoneless',
    title: 'Current template, zoneless, nothing else in the process (the L1 server)',
    server: 'dist/noinit/server/server.mjs',
  },
  {
    id: 'template-zoneless-sentry',
    title: 'Current template, zoneless, plus Sentry (the C4 server)',
    server: 'dist/noinit/server/server.mjs',
    nodeArgs: preload('sentry.mjs'),
  },
  {
    id: 'template-zoneless-exit',
    title: 'Current template, zoneless, plus a handler that logs and exits (the L3 server)',
    server: 'dist/noinit/server/server.mjs',
    nodeArgs: preload('exit-on-uncaught.mjs'),
  },
];

// src/app/pages/noinit.ts. `api`: the mock API answers 503. `host`: the request names port 4401
// in Host, so the relative call goes to the mock API, which answers 404 for /assets/config.json.
const CALLS = [
  { path: '/sub/42', title: 'component, subscribe() with no error callback', trigger: 'api' },
  {
    path: '/await/42',
    title: 'component, async ngOnInit with await, no try/catch',
    trigger: 'api',
  },
  { path: '/resolve/42', title: 'route resolver', trigger: 'api' },
  { path: '/rel/42', title: 'component, relative URL, Host: localhost:4401', trigger: 'host' },
];

const INTERESTING = [
  /^uncaughtException/,
  /^unhandledRejection/,
  /^ERROR/,
  /^fatal: /,
  /ERR_HTTP_INVALID_HEADER_VALUE/,
  /Http failure response/,
];

function interestingLines(log) {
  const seen = new Set();
  for (const line of log) {
    const text = line.trim();
    if (INTERESTING.some((re) => re.test(text)))
      seen.add(text.length > 160 ? `${text.slice(0, 157)}...` : text);
  }
  return [...seen].slice(0, 4);
}

const serverState = (server) =>
  server.alive ? 'alive' : `EXITED, code ${server.proc.exitCode ?? server.proc.signalCode}`;
const heading = (result) =>
  result.outcome === 'response' ? (/<h1>([^<]*)<\/h1>/.exec(result.body)?.[1] ?? '(no <h1>)') : '';
const pad = (s, n) => (s.length >= n ? `${s} ` : s + ' '.repeat(n - s.length));

async function runCase(shape, call) {
  await api({ status: 200, delay: 0 });
  const server = startNode(shape.id, [...(shape.nodeArgs ?? []), shape.server], {
    env: { PORT: String(SSR_PORT), NG_ALLOWED_HOSTS: 'localhost,127.0.0.1' },
  });
  const steps = [];
  try {
    await waitForPort(SSR_PORT, { handle: server });

    let r = await get(call.path);
    steps.push({
      label: 'visitor, API answers 200',
      result: describe(r),
      server: serverState(server),
    });

    let label;
    if (call.trigger === 'api') {
      await api({ status: 503 });
      label = 'one request, API answers 503';
      r = await get(call.path, { timeoutMs: 6_000 });
    } else {
      label = 'one request, Host: localhost:4401';
      r = await get(call.path, { host: `localhost:${API_PORT}`, timeoutMs: 6_000 });
    }
    await exitsWithin(server, 2_000);
    steps.push({ label, result: describe(r), h1: heading(r), server: serverState(server) });
    const failing = steps.at(-1);

    await api({ status: 200 });
    r = await get(call.path);
    steps.push({ label: 'next visitor', result: describe(r), server: serverState(server) });

    console.log(
      `    ${pad(call.path, 12)}${pad(failing.result, 44)}${pad(`<h1>${failing.h1}</h1>`, 20)}server: ${failing.server}`,
    );
    for (const line of interestingLines(server.log)) console.log(`        ${line}`);
  } finally {
    await stop(server);
  }
  return {
    shape: shape.id,
    call: call.path,
    title: call.title,
    command: ['node', ...(shape.nodeArgs ?? []), shape.server].map(scrub),
    steps,
    serverLog: server.log.map(scrub),
  };
}

async function environment() {
  const version = async (pkg) =>
    JSON.parse(await readFile(join(root, 'node_modules', pkg, 'package.json'), 'utf8')).version;
  const packages = {};
  for (const pkg of [
    '@angular/core',
    '@angular/ssr',
    'express',
    'zone.js',
    'rxjs',
    '@sentry/node',
  ]) {
    packages[pkg] = await version(pkg);
  }
  return {
    date: new Date().toISOString(),
    node: process.version,
    platform: `${os.type()} ${os.release()} ${os.arch()}`,
    packages,
  };
}

// --- main -------------------------------------------------------------------------------------
const missing = [...new Set(SHAPES.map((s) => s.server))].filter((p) => !existsSync(join(root, p)));
if (missing.length) {
  console.error(`missing builds: ${missing.join(', ')}\nrun "npm run poc:build" first`);
  process.exit(1);
}

const env = await environment();
console.log(
  `Angular ${env.packages['@angular/core']}, rxjs ${env.packages.rxjs}, Node ${env.node}, ${env.platform}`,
);

const apiHandle = startNode('api', ['backend/api.mjs'], { env: { API_STATUS: '200' } });
const rows = [];
try {
  await waitForPort(API_PORT, { handle: apiHandle });
  for (const shape of SHAPES) {
    console.log(`\n${shape.title}`);
    for (const call of CALLS) rows.push(await runCase(shape, call));
  }
} finally {
  await stop(apiHandle);
}

const evidenceDir = join(root, 'evidence', process.platform);
await mkdir(evidenceDir, { recursive: true });
await writeFile(join(evidenceDir, 'noinit.json'), JSON.stringify({ env, rows }, null, 2) + '\n');
console.log(`\nevidence written to evidence/${process.platform}/noinit.json`);
