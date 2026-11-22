import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { REQUEST } from '@angular/core';

/**
 * The usual server-side interceptor: a server-rendered page for a signed-in visitor needs that
 * visitor's session on the calls the server makes, so the request's Cookie header is copied onto
 * them. Nothing here is particular to this lab.
 */
export const cookieInterceptor: HttpInterceptorFn = (req, next) => {
  const request = inject(REQUEST, { optional: true });
  const cookie = request?.headers.get('cookie');

  return next(cookie ? req.clone({ setHeaders: { Cookie: cookie } }) : req);
};
