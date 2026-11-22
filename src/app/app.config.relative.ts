import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { HttpClient, provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideClientHydration } from '@angular/platform-browser';
import { firstValueFrom, tap } from 'rxjs';
import { routes } from './app.routes';
import { changeDetection } from './poc/change-detection';

/**
 * The second use the `provideAppInitializer` API reference names: runtime configuration loaded from
 * a relative URL before the first render. Identical to app.config.ts except for the URL, which is
 * relative and therefore rewritten by platform-server's `relativeUrlsTransformerInterceptorFn`
 * against the origin the engine derived from the request.
 */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    ...changeDetection,
    provideRouter(routes),
    provideClientHydration(),

    provideAppInitializer(() => {
      const http = inject(HttpClient);
      return firstValueFrom(
        http.get('/assets/config.json').pipe(
          tap((config) => {
            void config;
          }),
        ),
      );
    }),
    provideHttpClient(),
  ],
};
