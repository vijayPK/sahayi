import type { AuthResponse } from '../types/api';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(
    message: string,
    status: number,
    code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  auth?: boolean;
  retryOnUnauthorized?: boolean;
}

interface ApiErrorBody {
  error?: string;
  code?: string;
}

export class ApiClient {
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private refreshRequest: Promise<boolean> | null = null;
  private onSessionExpired?: () => void;
  private onSessionRefreshed?: (user: AuthResponse['user']) => void;
  private readonly baseUrl: string;
  private readonly fetcher: typeof fetch;

  constructor(
    baseUrl: string,
    fetcher: typeof fetch = fetch,
  ) {
    this.baseUrl = baseUrl;
    this.fetcher = fetcher;
  }

  setTokens(accessToken: string, refreshToken: string): void {
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
  }

  setAccessToken(accessToken: string): void {
    this.accessToken = accessToken;
  }

  getRefreshToken(): string | null {
    return this.refreshToken;
  }

  clearTokens(): void {
    this.accessToken = null;
    this.refreshToken = null;
  }

  setSessionCallbacks(callbacks: {
    onSessionExpired?: () => void;
    onSessionRefreshed?: (user: AuthResponse['user']) => void;
  }): void {
    this.onSessionExpired = callbacks.onSessionExpired;
    this.onSessionRefreshed = callbacks.onSessionRefreshed;
  }

  async request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    try {
      return await this.send<T>(path, options);
    } catch (error) {
      if (!(error instanceof ApiError)
          || error.status !== 401
          || options.auth === false
          || options.retryOnUnauthorized === false) {
        throw error;
      }

      const refreshed = await this.refreshSession();
      if (!refreshed) throw error;
      return this.send<T>(path, { ...options, retryOnUnauthorized: false });
    }
  }

  private async send<T>(path: string, options: ApiRequestOptions): Promise<T> {
    const { auth: shouldAuthenticate, body, headers: requestHeaders, ...requestOptions } = options;
    delete requestOptions.retryOnUnauthorized;
    const headers = new Headers(requestHeaders);
    if (body !== undefined) headers.set('content-type', 'application/json');
    if (shouldAuthenticate !== false && this.accessToken) {
      headers.set('authorization', `Bearer ${this.accessToken}`);
    }

    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      ...requestOptions,
      headers,
      credentials: 'omit',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let payload: unknown;
    if (response.status !== 204) {
      try {
        payload = await response.json();
      } catch {
        if (response.ok) {
          throw new ApiError('The server returned an invalid JSON response.', response.status, 'INVALID_RESPONSE');
        }
      }
    }
    if (!response.ok) {
      const body = payload && typeof payload === 'object'
        ? payload as ApiErrorBody
        : {};
      throw new ApiError(
        body.error || 'The request could not be completed.',
        response.status,
        body.code,
      );
    }
    return payload as T;
  }

  private async refreshSession(): Promise<boolean> {
    if (!this.refreshToken) {
      this.expireSession();
      return false;
    }
    if (!this.refreshRequest) {
      const currentRefreshToken = this.refreshToken;
      this.refreshRequest = this.send<AuthResponse>('/auth/refresh', {
        method: 'POST',
        body: { refreshToken: currentRefreshToken },
        auth: false,
        retryOnUnauthorized: false,
      }).then((response) => {
        this.setTokens(response.accessToken, response.refreshToken);
        this.onSessionRefreshed?.(response.user);
        return true;
      }).catch(() => {
        this.expireSession();
        return false;
      }).finally(() => {
        this.refreshRequest = null;
      });
    }
    return this.refreshRequest;
  }

  private expireSession(): void {
    this.clearTokens();
    this.onSessionExpired?.();
  }
}

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:10000/api/v1')
  .replace(/\/+$/, '');

export const api = new ApiClient(apiBaseUrl);
