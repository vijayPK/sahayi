import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { SessionService } from './session.service';

export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionService);
  const router = inject(Router);
  const accessToken = session.accessToken();

  const authenticatedRequest =
    !request.context.get(SKIP_AUTH) && accessToken
      ? request.clone({ setHeaders: { Authorization: `Bearer ${accessToken}` } })
      : request;

  return next(authenticatedRequest).pipe(
    catchError((error: unknown) => {
      if (
        !(error instanceof HttpErrorResponse) ||
        error.status !== 401 ||
        request.url.endsWith('/auth/login') ||
        request.url.endsWith('/auth/refresh') ||
        request.context.get(SKIP_AUTH)
      ) {
        return throwError(() => error);
      }

      return from(session.refreshAccessToken()).pipe(
        switchMap((newToken) =>
          next(
            request.clone({
              setHeaders: { Authorization: `Bearer ${newToken}` },
            }),
          ),
        ),
        catchError((refreshError) => {
          session.clear();
          void router.navigate(['/login'], { queryParams: { reason: 'expired' } });
          return throwError(() => refreshError);
        }),
      );
    }),
  );
};
