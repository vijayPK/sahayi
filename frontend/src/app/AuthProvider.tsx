import {
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { api } from '../services/api';
import { authApi } from '../services/endpoints';
import { AuthContext } from './AuthContext';
import type { AccountRole, AuthResponse, UserProfile } from '../types/api';

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api.setSessionCallbacks({
      onSessionExpired: () => setUser(null),
      onSessionRefreshed: (profile) => setUser(profile),
    });
    setReady(true);
    return () => api.setSessionCallbacks({});
  }, []);

  async function signIn(identifier: string, password: string): Promise<void> {
    const response: AuthResponse = await authApi.login({ identifier, password });
    api.setTokens(response.accessToken, response.refreshToken);
    setUser(response.user);
  }

  async function signOut(): Promise<void> {
    const refreshToken = api.getRefreshToken();
    try {
      if (refreshToken) await authApi.logout(refreshToken);
    } finally {
      api.clearTokens();
      setUser(null);
    }
  }

  async function reloadProfile(): Promise<UserProfile> {
    const response = await authApi.me();
    setUser(response.user);
    return response.user;
  }

  async function switchRole(role: AccountRole): Promise<void> {
    const response = await authApi.switchRole(role);
    api.setAccessToken(response.accessToken);
    setUser((current) => current ? { ...current, activeRole: role } : current);
    const profile = await authApi.me();
    setUser(profile.user);
  }

  const value = useMemo(() => ({
    user,
    ready,
    signIn,
    signOut,
    switchRole,
    reloadProfile,
    updateUser: setUser,
  }), [user, ready]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
