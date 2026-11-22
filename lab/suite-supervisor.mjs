/**
 * The arithmetic that turns one request into an outage. The SSR server runs in a container with
 * restart: always, the policy every deployment uses, and the question is what a handful of
 * requests costs in seconds of unavailability. Docker backs off like Kubernetes CrashLoopBackOff:
 * it doubles the wait after each failure and resets once the process has stayed up for a while.
 */
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { save } from './fuzz.mjs';

const PORT = 4010;
const req = (host, timeoutMs = 6000) =>
  new Promise((resolve) => {
    const t0 = performance.now();
    const s = net.connect(PORT, '127.0.0.1');
    let data = '';
    let done = false;
    const fin = (o) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      s.destroy();
      resolve({ ...o, ms: Math.round(performance.now() - t0) });
    };
    const timer = setTimeout(() => fin({ outcome: 'timeout' }), timeoutMs);
    s.on('connect', () =>
      s.write(`GET /products/42 HTTP/1.1\r\nHost: ${host}\r\nAccept: text/html\r\nConnection: close\r\n\r\n`),
    );
    s.on('data', (c) => (data += c));
    const parse = () => {
      const m = /^HTTP\/1\.[01] (\d{3})/.exec(data);
      fin(m ? { outcome: 'response', status: Number(m[1]) } : { outcome: 'closed' });
    };
    s.on('end', parse);
    s.on('close', () => (data ? parse() : fin({ outcome: 'closed' })));
    s.on('error', (e) => (data ? parse() : fin({ outcome: e.code })));
  });

const restarts = () =>
  Number(execFileSync('docker', ['inspect', '-f', '{{.RestartCount}}', 'ng-lab-ssr'], { encoding: 'utf8' }).trim());

const ALIVE = 'localhost:4000'; // the server's own origin inside the container
const KILL = 'localhost:4500'; // an internal service that answers 403

async function waitUntilServing(maxMs = 180_000) {
  const t0 = performance.now();
  for (;;) {
    const r = await req(ALIVE, 3000);
    if (r.outcome === 'response' && r.status === 200) return Math.round(performance.now() - t0);
    if (performance.now() - t0 > maxMs) return null;
    await sleep(200);
  }
}

console.log('suite: one request, a supervisor, and how long the site is gone\n');
await waitUntilServing();
const rows = [];

for (const shot of JSON.parse(process.env.SHOTS ?? "[1,2,3,4,5]")) {
  const before = restarts();
  const k = await req(KILL);
  const downMs = await waitUntilServing();
  const after = restarts();
  const row = {
    shot,
    killRequest: k.outcome === 'response' ? `HTTP ${k.status}` : k.outcome,
    msOfKillRequest: k.ms,
    secondsDown: downMs === null ? '>180' : (downMs / 1000).toFixed(1),
    restartCount: after,
    restartsAdded: after - before,
  };
  rows.push(row);
  console.log(
    `  shot ${shot}: kill=${row.killRequest.padEnd(12)} site unavailable ${String(row.secondsDown).padStart(6)} s   docker RestartCount=${after}`,
  );
}

const total = rows.reduce((s, r) => s + Number(r.secondsDown === '>180' ? 180 : r.secondsDown), 0);
console.log(`\n5 requests, ${rows.length} restarts, ${total.toFixed(1)} s of the site being gone.`);
save(process.env.OUT ?? 'supervisor-docker', rows);
