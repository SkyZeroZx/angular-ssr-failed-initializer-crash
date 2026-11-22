import { run, save, PORTS } from './fuzz.mjs';

const base = (extra = [], host = 'localhost') => [['Host', host], ['Accept', 'text/html'], ...extra];
const c = (id, { port, host = 'localhost', extra = [], note }) => ({
  id,
  port,
  headers: base(extra, host),
  note,
  target: '/products/42',
});

// Through the edge vhost that drops the port (proxy_set_header Host $host), the usual
// mitigation. Everything else the client sends is passed through.
const viaHost = PORTS.edgeHost;
const viaHttpHost = PORTS.edgeHttpHost;

const cases = [
  c('edge-host-baseline', { port: viaHost, note: 'ordinary visitor through the $host vhost' }),
  c('edge-host-Host-port', {
    port: viaHost,
    host: `localhost:${PORTS.admin}`,
    note: 'Host with a port, through $host: the proxy rewrites it (control, mitigation holds)',
  }),
  c('edge-httphost-Host-port', {
    port: viaHttpHost,
    host: `localhost:${PORTS.admin}`,
    note: 'the same through $http_host (control, section 5.1)',
  }),
  c('edge-host-XF-Port', {
    port: viaHost,
    extra: [['X-Forwarded-Port', String(PORTS.admin)]],
    note: 'X-Forwarded-Port through the $host vhost',
  }),
  c('edge-host-XF-Host', {
    port: viaHost,
    extra: [['X-Forwarded-Host', `localhost:${PORTS.admin}`]],
    note: 'X-Forwarded-Host with a port through the $host vhost',
  }),
  c('edge-host-Forwarded', {
    port: viaHost,
    extra: [['Forwarded', `host=localhost:${PORTS.admin}`]],
    note: 'Forwarded host parameter through the $host vhost',
  }),
  c('edge-host-XF-Port-tls', {
    port: viaHost,
    extra: [['X-Forwarded-Port', String(PORTS.tls)]],
    note: 'X-Forwarded-Port pointed at the TLS port',
  }),
  c('edge-host-XF-Port-ok', {
    port: viaHost,
    extra: [['X-Forwarded-Port', String(PORTS.ok)]],
    note: 'X-Forwarded-Port pointed at a service that answers 200 (control)',
  }),
];

console.log('suite: proxy headers vs. the "Host $host" mitigation, current template (AngularNodeAppEngine)\n');
console.log('[modern] NG_TRUST_PROXY_HEADERS=* (what the Angular proxy guidance tells you to set)');
const trusted = await run('modern', cases);
console.log('\n[modern-notrust] no trustProxyHeaders (22.x default)');
const untrusted = await run('modern-notrust', cases);
save('xff-modern', { trusted, untrusted });
