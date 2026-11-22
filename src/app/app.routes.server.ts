import { RenderMode, ServerRoute } from '@angular/ssr';

// Generated as `RenderMode.Prerender`. Every route is rendered per request here, so that the
// initializer runs at request time and the build never needs the mock API to be up.
export const serverRoutes: ServerRoute[] = [
  {
    path: '**',
    renderMode: RenderMode.Server,
  },
];
