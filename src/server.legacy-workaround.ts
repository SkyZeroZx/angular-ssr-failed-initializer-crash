/**
 * The workaround: src/server.legacy.ts plus an Express
 * error-handling middleware registered after the Angular handler that answers a fixed 500.
 * It deliberately does not reuse `err.status`, `err.headers` or `err.message`, which come from the
 * backend's answer. Everything else is identical to src/server.legacy.ts.
 */
import { APP_BASE_HREF } from '@angular/common';
import { CommonEngine, isMainModule } from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import bootstrap from './main.server';

const serverDistFolder = import.meta.dirname;
const distFolder = join(serverDistFolder, '../browser');
const indexHtml = join(serverDistFolder, 'index.server.html');

export function app(): express.Express {
  const server = express();

  const commonEngine = new CommonEngine({
    allowedHosts: [/* Configure your hosts here */]
  });

  server.set('view engine', 'html');
  server.set('views', distFolder);

  server.use(express.static(distFolder, {
    maxAge: '1y',
    index: false,
  }));

  server.use((req, res, next) => {
    const { protocol, originalUrl, baseUrl, headers } = req;

    commonEngine
      .render({
        bootstrap,
        documentFilePath: indexHtml,
        url: `${protocol}://${headers.host}${originalUrl}`,
        publicPath: distFolder,
        providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }],
      })
      .then((html) => res.send(html))
      .catch((err) => next(err));
  });

  // The workaround: the only addition to src/server.legacy.ts.
  server.use(
    (err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
      console.error('render failed:', (err as { message?: unknown } | null)?.message ?? err);
      if (res.headersSent) {
        res.end();
        return;
      }
      res.status(500).type('text/plain').send('Internal Server Error');
    },
  );

  return server;
}

function run(): void {
  const port = process.env['PORT'] || 4000;
  const server = app();
  server.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

if (isMainModule(import.meta.url)) {
  run();
}

export default bootstrap;
