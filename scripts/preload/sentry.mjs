// Scenarios L4 and C4. @sentry/node with its default integrations, loaded with `node --import`
// as Sentry's Node.js setup guide shows. The DSN points at a local port where nothing listens,
// so no event leaves the machine.
import * as Sentry from '@sentry/node';

Sentry.init({ dsn: 'http://public@127.0.0.1:9/1' });
