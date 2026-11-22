// Cause (d), first half, with zone.js alone (no Angular). @angular/ssr skips its process-level
// handlers when zone.js is loaded, on the assumption that zone.js already keeps the process alive.
// It does after an unhandled promise rejection; it does not after a throw from a callback, which is
// what Express's default error handler produces here.   node scripts/zone-only.cjs
const { spawn } = require('node:child_process');

if (process.argv[2] === 'child') {
  require('zone.js/node');
  console.log(
    `zone.js loaded: ${typeof Zone !== 'undefined'} | uncaughtException listeners: ` +
      `${process.listenerCount('uncaughtException')} | unhandledRejection listeners: ` +
      `${process.listenerCount('unhandledRejection')}`,
  );
  Promise.reject(new Error('a rejected promise nobody handles'));
  setTimeout(() => console.log('1. still alive 50 ms after the unhandled rejection'), 50);
  setTimeout(() => {
    throw new Error('thrown from a timer callback');
  }, 100);
  setTimeout(() => console.log('2. still alive after the throw'), 200);
} else {
  // stdout and stderr collected in arrival order, then filtered down to the lines that matter.
  const child = spawn(process.execPath, [__filename, 'child'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  child.on('close', (code) => {
    const lines = output
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^(zone\.js loaded|Error: |\d\. )/.test(l));
    for (const line of lines) console.log(line.slice(0, 120));
    console.log(`exit code: ${code}`);
  });
}
