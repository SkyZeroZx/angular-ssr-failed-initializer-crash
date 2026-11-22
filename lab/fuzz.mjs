/**
 * Fuzzes the authority (and path) the SSR engine derives from a request, and records three
 * things per case, independently:
 *   - what the visitor got back,
 *   - where the server's own bootstrap HttpClient call actually went (read from the target
 *     nginx access log, not from the server's own message),
 *   - whether the process survived.
 *
 * Targets are the containers in docker-compose.yml. Nothing leaves 127.0.0.1.
 */
import net from 'node:net';
import fs from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { root, startNode, waitForPort, exitsWithin, stop } from '../scripts/lib/lab.mjs';

const LAB = join(root, 'lab');
const TARGET_LOG = join(LAB, 'logs', 'targets.log');
const SSR_PORT = 4000;

export const PORTS = {
  edgeHttpHost: 8080,
  edgeHost: 8081,
  tls: 4443, // plain HTTP to a TLS port -> 400
  admin: 4500, // 403 + body
  err: 4501, // 500 + body
  ok: 4502, // 200 + body
  notfound: 4504, // 404
  redirect: 4505, // 302, outside 400-599
  redirectToErr: 4506,
  redirectToOk: 4507,
  closed: 4503, // nothing listening
};

/** One HTTP/1.1 request written on a raw socket. Full control of the request line and headers. */
export function raw({ port = SSR_PORT, target = '/products/42', headers = [], timeoutMs = 8000 }) {
  return new Promise((resolve) => {
    const started = performance.now();
    const socket = net.connect(port, '127.0.0.1');
    let data = '';
    let settled = false;
    const finish = (r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve({ ...r, ms: Math.round(performance.now() - started) });
    };
    const timer = setTimeout(() => finish({ outcome: 'timeout' }), timeoutMs);
    socket.on('connect', () => {
      const lines = headers.map(([k, v]) => `${k}: ${v}`).join('\r\n');
      socket.write(`GET ${target} HTTP/1.1\r\n${lines}\r\nConnection: close\r\n\r\n`);
    });
    socket.on('data', (c) => (data += c.toString('latin1')));
    const parse = () => {
      const m = /^HTTP\/1\.[01] (\d{3})/.exec(data);
      if (!m) return finish({ outcome: 'closed' });
      const i = data.indexOf('\r\n\r\n');
      finish({ outcome: 'response', status: Number(m[1]), body: i >= 0 ? data.slice(i + 4) : '' });
    };
    socket.on('end', parse);
    socket.on('close', () => (data ? parse() : finish({ outcome: 'closed' })));
    socket.on('error', (e) => (data ? parse() : finish({ outcome: e.code ?? 'error' })));
  });
}

const logSize = () => {
  try {
    return fs.statSync(TARGET_LOG).size;
  } catch {
    return 0;
  }
};
const logSince = (offset) => {
  try {
    const fd = fs.openSync(TARGET_LOG, 'r');
    const size = fs.fstatSync(fd).size;
    const buf = Buffer.alloc(Math.max(0, size - offset));
    fs.readSync(fd, buf, 0, buf.length, offset);
    fs.closeSync(fd);
    return buf
      .toString('utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
};

export const VARIANTS = {
  'fastify-cookie': {
    args: ['dist/fastify-cookie/server/server.mjs'],
    env: { NG_ALLOWED_HOSTS: 'localhost,127.0.0.1' },
  },
  // The generated server with zone.js, Sentry at its defaults (ladder scenario L4).
  'zone-cookie-sentry': {
    args: ['--import', './scripts/preload/sentry.mjs', 'dist/zone-cookie/server/server.mjs'],
    env: { NG_ALLOWED_HOSTS: 'localhost,127.0.0.1' },
  },
  'legacy-tight': {
    args: ['dist/legacy-relative/server/server.mjs'],
    env: { NG_ALLOWED_HOSTS: 'localhost' },
  },
  'fastify-tight': {
    args: ['dist/fastify-relative/server/server.mjs'],
    env: { NG_ALLOWED_HOSTS: 'localhost' },
  },
  // CommonEngine, zone.js first, relative-URL initializer. The shape that exits (L5).
  legacy: {
    args: ['dist/legacy-relative/server/server.mjs'],
    env: { NG_ALLOWED_HOSTS: 'localhost,127.0.0.1' },
  },
  // Same, with the allow-list an operator reaches for when the empty default 500s everything.
  'legacy-star': {
    args: ['dist/legacy-relative/server/server.mjs'],
    env: { NG_ALLOWED_HOSTS: '*' },
  },
  // Current template (AngularNodeAppEngine), zoneless, proxy headers trusted as the Angular
  // proxy guidance tells you to when you run behind one.
  modern: {
    args: ['dist/relative/server/server.mjs'],
    env: { NG_ALLOWED_HOSTS: 'localhost,127.0.0.1', NG_TRUST_PROXY_HEADERS: 'forwarded,x-forwarded-host,x-forwarded-port,x-forwarded-proto' },
  },
  'modern-notrust': {
    args: ['dist/relative/server/server.mjs'],
    env: { NG_ALLOWED_HOSTS: 'localhost,127.0.0.1' },
  },
  // Fastify, the server file from the CLI's own e2e test.
  fastify: {
    args: ['dist/fastify-relative/server/server.mjs'],
    env: { NG_ALLOWED_HOSTS: 'localhost,127.0.0.1', NG_TRUST_PROXY_HEADERS: 'forwarded,x-forwarded-host,x-forwarded-port,x-forwarded-proto' },
  },
  'fastify-star': {
    args: ['dist/fastify-relative/server/server.mjs'],
    env: { NG_ALLOWED_HOSTS: '*', NG_TRUST_PROXY_HEADERS: 'forwarded,x-forwarded-host,x-forwarded-port,x-forwarded-proto' },
  },
};

async function startVariant(name) {
  const v = VARIANTS[name];
  const h = startNode(name, v.args, { env: v.env });
  await waitForPort(SSR_PORT, { handle: h, timeoutMs: 60_000 });
  return h;
}

/** Runs one list of cases against one variant, restarting the server whenever a case kills it. */
export async function run(variant, cases, { quiet = false } = {}) {
  let server = await startVariant(variant);
  const results = [];
  for (const c of cases) {
    const before = logSize();
    const logFrom = server.log.length;
    const res = await raw(c);
    await sleep(250);
    const died = await exitsWithin(server, 1200);
    const hits = logSince(before).map((l) => {
      const m = /port=(\d+) host="([^"]*)" uri="([^"]*)" -> (\d+)/.exec(l);
      return m ? { port: Number(m[1]), host: m[2], uri: m[3], status: Number(m[4]) } : { raw: l };
    });
    const serverLog = server.log.slice(logFrom);
    const row = {
      id: c.id,
      note: c.note,
      sent: Object.fromEntries(c.headers.map(([k, v]) => [k, v])),
      target: c.target,
      via: c.port ?? SSR_PORT,
      client:
        res.outcome === 'response' ? `HTTP ${res.status}` : res.outcome,
      body: res.body ? res.body.slice(0, 400) : '',
      outboundHits: hits,
      process: died ? `EXITED code ${server.proc.exitCode}` : 'alive',
      serverLog: died ? serverLog.slice(-14) : serverLog.filter((l) => /failure|Error|error/.test(l)).slice(-4),
    };
    results.push(row);
    if (!quiet) {
      const where = hits.length ? hits.map((h) => `${h.port}(${h.status})`).join(',') : '-';
      console.log(
        `  ${String(c.id).padEnd(34)} client=${row.client.padEnd(14)} outbound=${where.padEnd(14)} ${row.process}`,
      );
    }
    if (died) {
      server = await startVariant(variant);
    }
  }
  await stop(server);
  return results;
}

export function save(name, data) {
  const file = join(LAB, 'evidence', `${name}.json`);
  fs.mkdirSync(join(LAB, 'evidence'), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  console.log(`\nwrote ${file}`);
}
