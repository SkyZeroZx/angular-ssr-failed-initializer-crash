import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideClientHydration } from '@angular/platform-browser';
import { routes } from './app.routes';
import { changeDetection } from './poc/change-detection';
import { cookieInterceptor } from './cookie.interceptor';

/**
 * No app initializer at all. The same failing call is made from a component or a resolver instead
 * (pages/noinit.ts, routed by app.routes.noinit.ts). The cookie interceptor of app.config.cookie.ts
 * is still in place, so every call the server makes while rendering carries the visitor's Cookie
 * header.
 */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    ...changeDetection,
    provideRouter(routes),
    provideClientHydration(),
    provideHttpClient(withInterceptors([cookieInterceptor])),
  ],
};
