/**
 * The control that separates this from angular/angular-cli#34754 and from the two PRs that fix it.
 *
 * Both PRs act on one premise: the request was aborted, so the platform was destroyed, so later
 * work touches destroyed state. Every guard they add reads `signal.aborted`, `platformRef.destroyed`,
 * `applicationRef.destroyed`, `moduleRef.injector.destroyed` or `destroyPromise`.
 *
 * Here the client never aborts. It opens the socket, writes one GET, and holds it open, reading,
 * until the server kills it. The timings below are: request written -> process exited, with the
 * client socket still open and still readable the whole time.
 */
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { startNode, waitForPort, exitsWithin, stop } from '../scripts/lib/lab.mjs';
import { save, VARIANTS } from './fuzz.mjs';

async function holdAndWatch(variantName, host) {
  const v = VARIANTS[variantName];
  const h = startNode(variantName, v.args, { env: v.env });
  await waitForPort(4000, { handle: h, timeoutMs: 60_000 });

  const socket = net.connect(4000, '127.0.0.1');
  const state = { closedByClient: false, bytes: 0, endEvent: null };
  socket.on('data', (c) => (state.bytes += c.length));
  socket.on('end', () => (state.endEvent = 'end'));
  socket.on('error', (e) => (state.endEvent = e.code));
  await new Promise((r) => socket.once('connect', r));

  const t0 = performance.now();
  // No Connection: close. The client asks to keep the connection and never closes it.
  socket.write(`GET /products/42 HTTP/1.1\r\nHost: ${host}\r\nAccept: text/html\r\nConnection: keep-alive\r\n\r\n`);

  const died = await exitsWithin(h, 10_000);
  const ms = Math.round(performance.now() - t0);
  await sleep(100);
  const row = {
    variant: variantName,
    host,
    clientEverClosed: state.closedByClient,
    socketWritable: socket.writable,
    bytesReceivedBeforeExit: state.bytes,
    socketEventAfterExit: state.endEvent,
    msFromRequestToExit: died ? ms : null,
    process: died ? `EXITED code ${h.proc.exitCode}` : 'alive',
    stack: h.log.filter((l) => /Error|at /.test(l)).slice(0, 6),
  };
  socket.destroy();
  if (!died) await stop(h);
  return row;
}

const rows = [];
rows.push(await holdAndWatch('legacy-tight', 'localhost:4500'));
rows.push(await holdAndWatch('legacy-tight', 'localhost:4443'));
rows.push(await holdAndWatch('legacy-tight', 'localhost:4506'));

for (const r of rows) {
  console.log(`host=${r.host.padEnd(18)} ${r.process}  after ${r.msFromRequestToExit} ms`);
  console.log(`  client closed the connection first: ${r.clientEverClosed}`);
  console.log(`  client socket writable at exit:     ${r.socketWritable}`);
  console.log(`  bytes the client received first:    ${r.bytesReceivedBeforeExit}`);
  console.log(`  ${r.stack[0] ?? ''}`);
  console.log(`  ${r.stack[1] ?? ''}`);
}
save('not-aborted', rows);
