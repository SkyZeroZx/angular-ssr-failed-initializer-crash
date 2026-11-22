/**
 * Scenario L2. The server file the Angular CLI's own e2e test writes for Fastify, verbatim
 * (angular/angular-cli v22.3.0, tests/e2e/tests/vite/ssr-entry-fastify.ts, the `src/server.ts` string).
 * Built by the `fastify` configuration of the `build` target (outputMode: server).
 */
import { AngularNodeAppEngine, writeResponseToNodeResponse, isMainModule, createNodeRequestHandler } from '@angular/ssr/node';
import fastify from 'fastify';

export function app() {
  const server = fastify();
  const angularNodeAppEngine = new AngularNodeAppEngine();
  server.get('/api/*', (req, reply) => reply.send({ hello: 'foo' }));
  server.get('*', async (req, reply) => {
    try {
      const response = await angularNodeAppEngine.handle(req.raw);
      if (response) {
        await writeResponseToNodeResponse(response, reply.raw);
      } else {
        reply.callNotFound();
      }
    } catch (error) {
      reply.send(error);
    }
  });

  return server;
}

const server = app();
if (isMainModule(import.meta.url)) {
  const port = +(process.env['PORT'] || 4000);
  server.listen({ port }, () => {
    console.log(`Fastify server listening on http://localhost:${port}`);
  });
}

export const reqHandler = createNodeRequestHandler(async (req, res) => {
  await server.ready();
  server.server.emit('request', req, res);
});
