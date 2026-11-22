import { run, save, PORTS } from './fuzz.mjs';

const H = (host, extra = []) => [['Host', host], ['Accept', 'text/html'], ...extra];
const c = (id, host, note, extra) => ({ id, headers: H(host, extra), note, target: '/products/42' });

const cases = [
  c('baseline', 'localhost:4000', 'ordinary visitor'),
  c('port-tls-4443', `localhost:${PORTS.tls}`, 'plain HTTP to a TLS port -> 400'),
  c('port-admin-4500', `localhost:${PORTS.admin}`, 'internal service -> 403 + body'),
  c('port-500-4501', `localhost:${PORTS.err}`, 'internal service -> 500 + body'),
  c('port-ok-4502', `localhost:${PORTS.ok}`, 'internal service -> 200 (control)'),
  c('port-404-4504', `localhost:${PORTS.notfound}`, '404'),
  c('port-302-4505', `localhost:${PORTS.redirect}`, '302, outside 400-599 (control)'),
  c('port-closed-4503', `localhost:${PORTS.closed}`, 'nothing listening (control, report 7)'),
  c('ip-admin-4500', `127.0.0.1:${PORTS.admin}`, 'the other allowed name'),
  c('notallowed-4500', `evil.test:${PORTS.admin}`, 'name outside the allow-list (control)'),
  c('spell-leadingzero', `localhost:0${PORTS.admin}`, 'port with a leading zero'),
  c('spell-upper', `LOCALHOST:${PORTS.admin}`, 'uppercase name'),
  c('spell-trailingdot', `localhost.:${PORTS.admin}`, 'trailing dot in the name'),
  c('spell-userinfo', `user@localhost:${PORTS.admin}`, 'userinfo in the Host header'),
  c('path-inject-admin', `localhost/admin`, 'a path in the Host header, CommonEngine builds url by concatenation'),
  c('path-inject-port', `localhost:${PORTS.admin}/x`, 'path plus port'),
];

console.log('suite: port of an allowed host, CommonEngine + zone.js, relative-URL initializer\n');
const results = await run('legacy', cases);
save('port-legacy', results);
