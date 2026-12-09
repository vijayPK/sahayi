import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from './api';
import type { AuthResponse, UserProfile } from '../types/api';

const user: UserProfile = {
  id: 'user-1',
  fullName: 'Test User',
  email: 'test@example.invalid',
  mobileNumber: '+15555550123',
  emailVerified: true,
  mobileVerified: false,
  active: true,
  placeName: null,
  profileImagePath: null,
  activeRole: 'JOB_POSTER',
  roles: ['JOB_POSTER'],
  employeeCategories: [],
  availabilityStatus: null,
  location: null,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('ApiClient', () => {
  it('does not forward client-only options to fetch', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ ok: true }));
    const client = new ApiClient('https://api.example.invalid', fetcher);

    await client.request('/public', {
      method: 'GET',
      auth: false,
      retryOnUnauthorized: false,
    });

    const [, options] = fetcher.mock.calls[0];
    expect(options).not.toHaveProperty('auth');
    expect(options).not.toHaveProperty('retryOnUnauthorized');
    expect(options?.credentials).toBe('omit');
  });

  it('surfaces malformed successful API responses instead of returning undefined', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('not-json'));
    const client = new ApiClient('https://api.example.invalid', fetcher);
    const request = client.request('/malformed');

    await expect(request).rejects.toMatchObject({
      name: 'ApiError',
      status: 200,
      code: 'INVALID_RESPONSE',
    });
    await expect(request).rejects.toBeInstanceOf(ApiError);
  });

  it('shares one refresh request across concurrent unauthorized calls', async () => {
    let protectedCalls = 0;
    let refreshCalls = 0;
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        const body = JSON.parse(String(init?.body)) as { refreshToken: string };
        expect(body.refreshToken).toBe('old-refresh');
        const refreshed: AuthResponse = {
          accessToken: 'new-access',
          refreshToken: 'new-refresh',
          tokenType: 'Bearer',
          expiresIn: 900,
          user,
        };
        return jsonResponse(refreshed);
      }

      protectedCalls += 1;
      const authorization = new Headers(init?.headers).get('authorization');
      if (authorization !== 'Bearer new-access') return jsonResponse({ error: 'Unauthorized' }, 401);
      return jsonResponse({ authorization });
    });
    const client = new ApiClient('https://api.example.invalid', fetcher);
    client.setTokens('expired-access', 'old-refresh');

    const [first, second] = await Promise.all([
      client.request<{ authorization: string }>('/protected'),
      client.request<{ authorization: string }>('/protected'),
    ]);

    expect(refreshCalls).toBe(1);
    expect(protectedCalls).toBe(4);
    expect(first.authorization).toBe('Bearer new-access');
    expect(second.authorization).toBe('Bearer new-access');
    expect(client.getRefreshToken()).toBe('new-refresh');
  });
});
