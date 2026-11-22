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

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    ...changeDetection,
    provideRouter(routes),
    provideClientHydration(),

    // The example of the `provideAppInitializer` API reference
    // (packages/core/src/application/application_init.ts), unchanged except for the URL,
    // which points at the local mock API (backend/api.mjs). No error handling, as in the reference.
    provideAppInitializer(() => {
      const http = inject(HttpClient);
      return firstValueFrom(
        http.get('http://127.0.0.1:4401/api/user').pipe(
          tap((user) => {
            void user;
          }),
        ),
      );
    }),
    provideHttpClient(),
  ],
};
