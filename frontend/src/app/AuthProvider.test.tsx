// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from './AuthContext';
import { AuthProvider } from './AuthProvider';
import { api } from '../services/api';
import { authApi } from '../services/endpoints';
import type { AuthResponse, UserProfile } from '../types/api';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, String(value));
  }
}

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: new MemoryStorage(),
});
Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: new MemoryStorage(),
});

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

function SessionProbe() {
  const { user: currentUser, signIn } = useAuth();
  return (
    <>
      <span>{currentUser?.fullName || 'Signed out'}</span>
      <button onClick={() => void signIn('test@example.invalid', 'test-password')}>
        Sign in
      </button>
    </>
  );
}

afterEach(() => {
  api.clearTokens();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('AuthProvider', () => {
  it('keeps returned tokens in memory rather than browser storage', async () => {
    const response: AuthResponse = {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      tokenType: 'Bearer',
      expiresIn: 900,
      user,
    };
    vi.spyOn(authApi, 'login').mockResolvedValue(response);
    render(<AuthProvider><SessionProbe /></AuthProvider>);

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Test User')).toBeTruthy();
    expect(api.getRefreshToken()).toBe('refresh-token');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
