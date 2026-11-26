import { inject } from '@angular/core';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { isApiRequest, RUNTIME_CONFIG } from '../config/runtime-config';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const config = inject(RUNTIME_CONFIG);
  if (!isApiRequest(request.url, config.apiBaseUrl, window.location.origin)) return next(request);
  const auth = inject(AuthService);
  return from(auth.accessToken()).pipe(
    switchMap(token => next(token ? request.clone({ setHeaders: { Authorization: 'Bearer ' + token } }) : request)),
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) void auth.clear();
      return throwError(() => error);
    }),
  );
};
