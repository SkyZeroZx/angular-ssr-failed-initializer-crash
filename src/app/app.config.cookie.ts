import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideClientHydration } from '@angular/platform-browser';
import { firstValueFrom, tap } from 'rxjs';
import { routes } from './app.routes';
import { changeDetection } from './poc/change-detection';
import { cookieInterceptor } from './cookie.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    ...changeDetection,
    provideRouter(routes),
    provideClientHydration(),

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
    provideHttpClient(withInterceptors([cookieInterceptor])),
  ],
};
