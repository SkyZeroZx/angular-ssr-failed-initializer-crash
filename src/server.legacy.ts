/**
 * CommonEngine server file, built by the `build-legacy` target (application builder, no `outputMode`,
 * zone.js in `polyfills`).
 *
 * Everything from `export function app()` to `return server;` is the template the CLI ships today in
 * @schematics/angular 22.3.0 (ssr/files/server-builder/server.ts.template, lines 9-48), which
 * `ng add @angular/ssr` writes for a project on the webpack builders. Only the two webpack-specific
 * parts of that template are replaced by their application-builder equivalents:
 *   - the dist folders come from `import.meta.dirname` instead of `process.cwd()`;
 *   - the `__non_webpack_require__` main-module check becomes `isMainModule(import.meta.url)`.
 * The render call and its `.catch((err) => next(err))` (template lines 35-44) are unchanged.
 */
import { APP_BASE_HREF } from '@angular/common';
import { CommonEngine, isMainModule } from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import bootstrap from './main.server';

const serverDistFolder = import.meta.dirname;
const distFolder = join(serverDistFolder, '../browser');
const indexHtml = join(serverDistFolder, 'index.server.html');

// The Express app is exported so that it can be used by serverless Functions.
export function app(): express.Express {
  const server = express();

  const commonEngine = new CommonEngine({
    allowedHosts: [/* Configure your hosts here */]
  });

  server.set('view engine', 'html');
  server.set('views', distFolder);

  // Example Express Rest API endpoints
  // server.get('/api/{*splat}', (req, res) => { });
  // Serve static files from /browser
  server.use(express.static(distFolder, {
    maxAge: '1y',
    index: false,
  }));

  // All regular routes use the Angular engine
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

  return server;
}

function run(): void {
  const port = process.env['PORT'] || 4000;

  // Start up the Node server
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
