import React, { createContext, useContext, useState, type ReactNode } from 'react';
import {
  authenticateUser,
  clearStoredSession,
  getStoredSession,
  isEmailRegistered,
  registerUser,
  resetUserPassword,
  type AuthSession,
} from '../database/authDatabase';

interface AuthContextValue {
  session: AuthSession | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  signup: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  resetPassword: (
    email: string,
    newPassword: string,
    verificationToken: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  checkEmailExists: (email: string) => Promise<boolean>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSession | null>(() => getStoredSession());

  const login = async (email: string, password: string) => {
    const res = await authenticateUser(email, password);
    if (res.ok) {
      setSession(res.session);
      return { ok: true as const };
    }
    return { ok: false as const, error: res.error };
  };

  const signup = async (name: string, email: string, password: string) => {
    const res = await registerUser(name, email, password);
    if (res.ok) {
      return { ok: true as const };
    }
    return { ok: false as const, error: res.error };
  };

  const checkEmailExists = async (email: string) => {
    return isEmailRegistered(email);
  };

  const resetPassword = async (
    email: string,
    newPassword: string,
    verificationToken: string
  ) => {
    if (!verificationToken) {
      return { ok: false as const, error: 'Email verification is required before resetting password.' };
    }
    try {
      const resp = await fetch('/api/auth/consume-reset-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, verificationToken }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok) {
        return {
          ok: false as const,
          error: data?.error || 'Email verification failed or expired. Please verify your OTP again.',
        };
      }
    } catch {
      return {
        ok: false as const,
        error: 'Unable to reach verification server. Please ensure the backend is running.',
      };
    }
    return resetUserPassword(email, newPassword);
  };

  const logout = () => {
    clearStoredSession();
    setSession(null);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        isAuthenticated: session !== null,
        login,
        signup,
        resetPassword,
        checkEmailExists,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};
