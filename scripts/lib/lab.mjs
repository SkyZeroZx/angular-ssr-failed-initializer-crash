// Small harness shared by the lab scripts. Everything talks to 127.0.0.1 only.
import { spawn } from 'node:child_process';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SSR_PORT = 4000;
export const API_PORT = 4401;

/** Starts `node <args>` from the project root and keeps its output. */
export function startNode(name, args, { env = {} } = {}) {
  const proc = spawn(process.execPath, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const log = [];
  const collect = (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.trim()) log.push(line);
    }
  };
  proc.stdout.on('data', collect);
  proc.stderr.on('data', collect);
  const exited = new Promise((resolve) => proc.on('exit', (code, signal) => resolve({ code, signal })));
  return {
    name,
    proc,
    log,
    exited,
    get alive() {
      return proc.exitCode === null && proc.signalCode === null;
    },
  };
}

export async function stop(handle) {
  if (handle?.alive) {
    handle.proc.kill();
    await handle.exited;
  }
}

/**
 * Resolves once something accepts connections on the port. Startup can be slow when node_modules
 * sits on a network-like filesystem (WSL reading /mnt/c: @sentry/node alone takes ~30 s), hence the
 * generous default. With `handle`, fails as soon as that process exits, showing its output.
 */
export async function waitForPort(port, { timeoutMs = 90_000, handle } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (handle && !handle.alive) {
      throw new Error(
        `${handle.name} exited (code ${handle.proc.exitCode}) before listening on ${port}:\n` +
          handle.log.slice(-20).join('\n'),
      );
    }
    const open = await new Promise((resolve) => {
      const socket = net.connect(port, '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => resolve(false));
    });
    if (open) return;
    await sleep(100);
  }
  throw new Error(`nothing listening on 127.0.0.1:${port} after ${timeoutMs} ms`);
}

/** Waits up to `ms` for the process to exit; returns true if it did. */
export async function exitsWithin(handle, ms) {
  if (!handle.alive) return true;
  const result = await Promise.race([handle.exited.then(() => true), sleep(ms).then(() => false)]);
  return result;
}

/**
 * One plain HTTP/1.1 GET written on a raw socket, so that nothing (no client library) alters the
 * request. Resolves with what came back: a status, or how the connection ended.
 */
export function get(path, { port = SSR_PORT, host = `localhost:${port}`, timeoutMs = 5_000 } = {}) {
  return new Promise((resolve) => {
    const started = performance.now();
    const socket = net.connect(port, '127.0.0.1');
    let raw = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve({ ...result, ms: Math.round(performance.now() - started) });
    };
    const timer = setTimeout(() => finish({ outcome: 'timeout', timeoutMs }), timeoutMs);
    socket.on('connect', () => {
      socket.write(`GET ${path} HTTP/1.1\r\nHost: ${host}\r\nAccept: text/html\r\nConnection: close\r\n\r\n`);
    });
    socket.on('data', (chunk) => {
      raw += chunk.toString('latin1');
    });
    const parse = () => {
      const match = /^HTTP\/1\.[01] (\d{3})/.exec(raw);
      if (!match) return finish({ outcome: 'closed' });
      const split = raw.indexOf('\r\n\r\n');
      finish({
        outcome: 'response',
        status: Number(match[1]),
        headers: split >= 0 ? raw.slice(0, split) : raw,
        body: split >= 0 ? raw.slice(split + 4) : '',
      });
    };
    socket.on('end', parse);
    socket.on('close', () => (raw ? parse() : finish({ outcome: 'closed' })));
    socket.on('error', (error) => (raw ? parse() : finish({ outcome: error.code ?? 'error' })));
  });
}

/** Human-readable form of a `get()` result. */
export function describe(result) {
  switch (result.outcome) {
    case 'response':
      return `HTTP ${result.status} in ${result.ms} ms`;
    case 'timeout':
      return `no response in ${result.timeoutMs / 1000} s`;
    case 'closed':
      return `no response (connection closed) after ${result.ms} ms`;
    case 'ECONNREFUSED':
      return 'refused (ECONNREFUSED)';
    default:
      return `no response (${result.outcome}) after ${result.ms} ms`;
  }
}

/** Lab control of the mock API (backend/api.mjs). */
export async function api(params) {
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`http://127.0.0.1:${API_PORT}/__control?${query}`);
  if (!response.ok) throw new Error(`API control failed: ${response.status}`);
  return response.json();
}
