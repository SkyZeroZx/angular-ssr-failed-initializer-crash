// Cause (d), second half (L4). Once zone.js is loaded, process.listeners() stops reporting the
// 'uncaughtException' listeners registered before it, although they are still there and still run.
// Sentry, PM2 (cluster mode), Honeybadger and source-map-support ask process.listeners() whether
// anyone else handles uncaught exceptions; when the list is empty they exit, as Node would have.
//   node scripts/zone-listeners.cjs
process.on('uncaughtException', function registeredBeforeZone() {});
const show = (label) =>
  console.log(
    `${label}:`,
    process.listeners('uncaughtException').map((l) => l.name || '(anonymous)'),
    'listenerCount:',
    process.listenerCount('uncaughtException'),
  );

show('before zone.js ');
require('zone.js/node');
show('after zone.js  ');
process.on('uncaughtException', function registeredAfterZone() {});
show('one more added ');
