// Runs the scenarios of the README, controls first, then best case to worst case.
// Same application and same failing bootstrap call in every scenario; only the server shape changes.
//
//   node scripts/ladder.mjs              every scenario, in README order
//   node scripts/ladder.mjs L5 C2        only those
//   node scripts/ladder.mjs sweep        the L5 shape once per backend status (sample of 4xx/5xx)
//   node scripts/ladder.mjs sweep --all  the L5 shape once per backend status, 400 to 599
//
// Every request goes to 127.0.0.1. Results are printed and written to evidence/<platform>/<id>.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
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

// Evidence files keep the full server log, stack traces included. The absolute location of this
// checkout (which names the local user) is replaced by <root> before anything is written.
const rootForms = [
  [pathToFileURL(root).href, 'file:///<root>'],
  [root, '<root>'],
  [root.replaceAll('\\', '/'), '<root>'],
];
const scrub = (line) => rootForms.reduce((text, [form, to]) => text.replaceAll(form, to), line);

const BUILD = {
  modern: 'dist/ng-crash/server/server.mjs',
  modernZone: 'dist/modern-zone/server/server.mjs',
  fastify: 'dist/fastify/server/server.mjs',
  legacy: 'dist/legacy/server/server.mjs',
  legacyWorkaround: 'dist/legacy-workaround/server/server.mjs',
};

const SCENARIOS = [
  {
    id: 'C1',
    title: 'Control. CommonEngine shape (as L5), API process stopped: connection refused, status 0',
    server: BUILD.legacy,
    failure: 'down',
  },
  {
    id: 'C2',
    title: 'Control. CommonEngine shape (as L5) plus an Express error middleware (the workaround)',
    server: BUILD.legacyWorkaround,
    failure: 503,
  },
  {
    id: 'C3',
    title: 'Control. Current template with zone.js, nothing else in the process',
    server: BUILD.modernZone,
    failure: 503,
  },
  {
    id: 'C4',
    title: 'Control. Current template as generated (zoneless) with Sentry',
    server: BUILD.modern,
    nodeArgs: preload('sentry.mjs'),
    failure: 503,
  },
  {
    id: 'L1',
    title: 'Current template as generated (AngularNodeAppEngine, zoneless), nothing else in the process',
    server: BUILD.modern,
    failure: 503,
  },
  {
    id: 'L2',
    title: "Current engine on Fastify, the server file of the CLI's own e2e test",
    server: BUILD.fastify,
    failure: 503,
    showBody: true,
  },
  {
    id: 'L3',
    title: 'Current template as generated plus an uncaughtException handler that logs and exits',
    server: BUILD.modern,
    nodeArgs: preload('exit-on-uncaught.mjs'),
    failure: 503,
  },
  {
    id: 'L4',
    title: 'Current template with zone.js plus Sentry (Sentry.init(), default integrations)',
    server: BUILD.modernZone,
    nodeArgs: preload('sentry.mjs'),
    failure: 503,
  },
  {
    id: 'L5',
    title: 'CommonEngine server file, application builder without outputMode, zone.js first',
    server: BUILD.legacy,
    failure: 503,
  },
];

const INTERESTING = [
  /Http failure response/,
  /ERR_HTTP_INVALID_HEADER_VALUE/,
  /^uncaughtException/,
  /^fatal: /,
  /^render failed/,
];

function interestingLines(log) {
  const seen = new Set();
  for (const line of log) {
    const text = line.trim();
    if (INTERESTING.some((re) => re.test(text))) seen.add(text.length > 160 ? `${text.slice(0, 157)}...` : text);
  }
  return [...seen].slice(0, 5);
}

function serverState(server) {
  return server.alive ? 'alive' : `EXITED, code ${server.proc.exitCode ?? server.proc.signalCode}`;
}

function short(result) {
  if (result.outcome === 'response') return `HTTP ${result.status}`;
  if (result.outcome === 'timeout') return 'no response';
  if (result.outcome === 'ECONNREFUSED') return 'refused';
  return `cut (${result.outcome === 'closed' ? 'connection closed' : result.outcome})`;
}

function tally(results) {
  const counts = {};
  for (const r of results) counts[short(r)] = (counts[short(r)] ?? 0) + 1;
  return Object.entries(counts)
    .map(([k, v]) => `${v} x ${k}`)
    .join(', ');
}

const pad = (s, n) => (s.length >= n ? `${s} ` : s + ' '.repeat(n - s.length));

let apiHandle;
async function startApi() {
  apiHandle = startNode('api', ['backend/api.mjs'], { env: { API_STATUS: '200' } });
  await waitForPort(API_PORT, { handle: apiHandle });
}

async function runScenario(s) {
  const steps = [];
  const print = (label, text, state) => {
    console.log(`    ${pad(label, 44)}${pad(text, 48)}server: ${state}`);
  };

  await api({ status: 200, delay: 0 });
  const server = startNode(s.id, [...(s.nodeArgs ?? []), s.server], {
    env: { PORT: String(SSR_PORT), NG_ALLOWED_HOSTS: 'localhost,127.0.0.1' },
  });
  console.log(`\n${s.id}  ${s.title}`);
  console.log(`    node ${[...(s.nodeArgs ?? []).map((a) => a.replace(/^file:.*\/scripts\//, 'scripts/')), s.server].join(' ')}`);

  try {
    await waitForPort(SSR_PORT, { handle: server });

    // 1. An ordinary visitor while the API is healthy.
    let r = await get('/products/42');
    steps.push({ label: 'visitor, API answers 200', result: r, server: serverState(server) });
    print('visitor, API answers 200', describe(r), serverState(server));

    // 2. Five visitors whose renders are in flight (API slow), then one request whose call fails.
    let inflight = [];
    let failingLabel;
    if (s.failure === 'down') {
      await stop(apiHandle);
      failingLabel = 'one request, API stopped';
    } else {
      await api({ delay: 1500 });
      inflight = Array.from({ length: 5 }, () => get('/products/42', { timeoutMs: 8_000 }));
      await sleep(300);
      await api({ status: s.failure, delay: 0 });
      failingLabel = `one request, API answers ${s.failure}`;
    }

    r = await get('/products/42', { timeoutMs: 5_000 });
    await exitsWithin(server, 3_000);
    steps.push({ label: failingLabel, result: r, server: serverState(server) });
    print(failingLabel, describe(r), serverState(server));
    if (s.showBody && r.outcome === 'response') {
      console.log(`      content-type: ${/content-type: *([^\r\n]+)/i.exec(r.headers)?.[1] ?? '?'}`);
      console.log(`      body: ${r.body.length > 600 ? `${r.body.slice(0, 597)}...` : r.body}`);
    }

    if (inflight.length) {
      const results = await Promise.all(inflight);
      steps.push({ label: '5 visitors in flight at that moment', results, server: serverState(server) });
      print('5 visitors in flight at that moment', tally(results), serverState(server));
    }

    // 3. The API is healthy again: the next visitor.
    if (s.failure === 'down') await startApi();
    await api({ status: 200, delay: 0 });
    r = await get('/products/42');
    steps.push({ label: 'next visitor, API answers 200 again', result: r, server: serverState(server) });
    print('next visitor, API answers 200 again', describe(r), serverState(server));

    const lines = interestingLines(server.log);
    if (lines.length) {
      console.log('    server log:');
      for (const line of lines) console.log(`      ${line}`);
    }
  } finally {
    await stop(server);
  }

  return {
    id: s.id,
    title: s.title,
    command: ['node', ...(s.nodeArgs ?? []), s.server].map(scrub),
    steps,
    serverLog: server.log.map(scrub),
  };
}

async function sweep(all) {
  const statuses = all
    ? Array.from({ length: 200 }, (_, i) => 400 + i)
    : [200, 400, 401, 403, 404, 407, 429, 500, 502, 503, 504];
  console.log(`\nsweep  L5 shape (${BUILD.legacy}), one request per backend status`);
  const rows = [];
  for (const status of statuses) {
    await api({ status: 200, delay: 0 });
    const server = startNode(`sweep-${status}`, [BUILD.legacy], {
      env: { PORT: String(SSR_PORT), NG_ALLOWED_HOSTS: 'localhost,127.0.0.1' },
    });
    try {
      await waitForPort(SSR_PORT, { handle: server });
      await get('/products/42');
      await api({ status });
      const r = await get('/products/42', { timeoutMs: 5_000 });
      await exitsWithin(server, 2_000);
      const row = { status, result: describe(r), server: serverState(server) };
      rows.push(row);
      if (!all) console.log(`    ${pad(`API answers ${status}`, 24)}${pad(describe(r), 48)}server: ${row.server}`);
    } finally {
      await stop(server);
    }
  }
  if (all) {
    const exited = rows.filter((r) => r.server.startsWith('EXITED')).map((r) => r.status);
    const alive = rows.filter((r) => !r.server.startsWith('EXITED')).map((r) => `${r.status} (${r.result})`);
    console.log(`    process exited for ${exited.length} of ${rows.length} statuses`);
    console.log(`    process alive for: ${alive.join(', ') || 'none'}`);
  }
  return { id: all ? 'sweep-all' : 'sweep', rows };
}

async function environment() {
  const version = async (pkg) =>
    JSON.parse(await readFile(join(root, 'node_modules', pkg, 'package.json'), 'utf8')).version;
  const packages = {};
  for (const pkg of [
    '@angular/core',
    '@angular/common',
    '@angular/ssr',
    '@angular/build',
    'express',
    'finalhandler',
    'zone.js',
    'fastify',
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
const args = process.argv.slice(2);
const missing = Object.values(BUILD).filter((p) => !existsSync(join(root, p)));
if (missing.length) {
  console.error(`missing builds: ${missing.join(', ')}\nrun "npm run poc:build" first`);
  process.exit(1);
}

const evidenceDir = join(root, 'evidence', process.platform);
await mkdir(evidenceDir, { recursive: true });
const env = await environment();
console.log(
  `Angular ${env.packages['@angular/core']}, @angular/ssr ${env.packages['@angular/ssr']}, ` +
    `Express ${env.packages.express} (finalhandler ${env.packages.finalhandler}), ` +
    `zone.js ${env.packages['zone.js']}, Node ${env.node}, ${env.platform}`,
);
await writeFile(join(evidenceDir, 'environment.json'), JSON.stringify(env, null, 2) + '\n');

await startApi();
try {
  if (args[0] === 'sweep') {
    const result = await sweep(args.includes('--all'));
    await writeFile(join(evidenceDir, `${result.id}.json`), JSON.stringify({ ...result, env }, null, 2) + '\n');
  } else {
    const wanted = args.length ? args.map((a) => a.toUpperCase()) : SCENARIOS.map((s) => s.id);
    const unknown = wanted.filter((id) => !SCENARIOS.some((s) => s.id === id));
    if (unknown.length) throw new Error(`unknown scenario(s): ${unknown.join(', ')}`);
    for (const s of SCENARIOS.filter((x) => wanted.includes(x.id))) {
      const result = await runScenario(s);
      await writeFile(join(evidenceDir, `${s.id}.json`), JSON.stringify({ ...result, env }, null, 2) + '\n');
    }
  }
} finally {
  await stop(apiHandle);
}
console.log(`\nevidence written to evidence/${process.platform}/`);
