import { createContext, useContext } from 'react';
import type { AccountRole, UserProfile } from '../types/api';

export interface AuthContextValue {
  user: UserProfile | null;
  ready: boolean;
  signIn: (identifier: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  switchRole: (role: AccountRole) => Promise<void>;
  reloadProfile: () => Promise<UserProfile>;
  updateUser: (user: UserProfile) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
