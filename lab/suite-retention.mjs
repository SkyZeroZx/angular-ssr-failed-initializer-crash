/**
 * E: the current template (zoneless AngularNodeAppEngine) is the row every run so far reported as
 * "alive". It answers the triggering request with nothing. This measures what "nothing" costs:
 * whether the connection and the work behind it are ever released, and what happens to a visitor
 * who arrives while they are held.
 */
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { startNode, waitForPort, stop } from '../scripts/lib/lab.mjs';
import { raw, save, VARIANTS } from './fuzz.mjs';

const rss = (pid) => {
  try {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).WorkingSet64`],
      { encoding: 'utf8' },
    );
    return Math.round(Number(out.trim()) / 1048576);
  } catch {
    return null;
  }
};

/** One triggering request on a socket the client holds open and never reads to completion. */
function hold(host) {
  return new Promise((resolve) => {
    const s = net.connect(4000, '127.0.0.1');
    let bytes = 0;
    s.on('data', (c) => (bytes += c.length));
    s.on('error', () => {});
    s.once('connect', () => {
      s.write(`GET /products/42 HTTP/1.1\r\nHost: ${host}\r\nAccept: text/html\r\nConnection: keep-alive\r\n\r\n`);
      resolve({ socket: s, get bytes() { return bytes; } });
    });
  });
}

const v = VARIANTS['modern-notrust'];
const h = startNode('modern', v.args, { env: v.env });
await waitForPort(4000, { handle: h, timeoutMs: 60_000 });
const pid = h.proc.pid;

const steps = [];
const record = (label, extra = {}) => {
  const row = { label, rssMB: rss(pid), ...extra };
  steps.push(row);
  console.log(`  ${label.padEnd(44)} rss=${String(row.rssMB).padStart(4)} MB  ${Object.entries(extra).map(([k, val]) => `${k}=${val}`).join(' ')}`);
  return row;
};

console.log('E: what an unanswered render costs on the current template (zoneless)\n');
const first = await raw({ headers: [['Host', 'localhost:4502'], ['Accept', 'text/html']] });
record('baseline visitor (API answers 200)', { client: first.outcome === 'response' ? `HTTP ${first.status}` : first.outcome });
await sleep(500);
record('idle');

const held = [];
for (const batch of [100, 200]) {
  for (let i = 0; i < batch; i++) held.push(await hold('localhost:4500'));
  await sleep(4000);
  const answered = held.filter((x) => x.bytes > 0).length;
  const visitor = await raw({ headers: [['Host', 'localhost:4502'], ['Accept', 'text/html']], timeoutMs: 10_000 });
  record(`${held.length} triggering requests held open`, {
    answered,
    held: held.length,
    visitor: visitor.outcome === 'response' ? `HTTP ${visitor.status}` : visitor.outcome,
    alive: h.alive,
  });
}

await sleep(8000);
record('8 s later, still holding', { answered: held.filter((x) => x.bytes > 0).length, alive: h.alive });

for (const x of held) x.socket.destroy();
await sleep(6000);
record('all client sockets destroyed, 6 s later', { alive: h.alive });

const after = await raw({ headers: [['Host', 'localhost:4502'], ['Accept', 'text/html']], timeoutMs: 10_000 });
record('visitor after the clients gave up', { client: after.outcome === 'response' ? `HTTP ${after.status}` : after.outcome });

await stop(h);
save('retention-modern', steps);
