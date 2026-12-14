"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { authService } from "@/lib/api";
import { apiClient, onSessionExpired } from "@/lib/api/api-client";
import type { BackendUser, LoginDto } from "@/lib/api/types";

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

interface AuthState {
  user: BackendUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

interface AuthContextValue extends AuthState {
  login: (credentials: LoginDto) => Promise<BackendUser>;
  /** Establish a session from a token+user obtained via OTP/passkey flows. */
  establishSession: (accessToken: string, user: BackendUser) => void;
  /** Refresh user profile (including permissions) from GET /auth/me. */
  refreshUser: () => Promise<BackendUser | null>;
  logout: () => Promise<void>;
}

// ─────────────────────────────────────────────────────────────
// Context
// ─────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

// Storage keys
const STORAGE_KEY_USER = "infield_user";
const STORAGE_KEY_TOKEN = "infield_token";

// ─────────────────────────────────────────────────────────────
// Provider
// ─────────────────────────────────────────────────────────────

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [state, setState] = useState<AuthState>({
    user: null,
    isAuthenticated: false,
    isLoading: true,
  });

  // Restore auth state from localStorage on mount
  useEffect(() => {
    const storedUser = localStorage.getItem(STORAGE_KEY_USER);
    const storedToken = localStorage.getItem(STORAGE_KEY_TOKEN);

    if (storedUser && storedToken) {
      try {
        const user = JSON.parse(storedUser) as BackendUser;
        // Restore token to API client
        import("@/lib/api/api-client").then(({ apiClient }) => {
          apiClient.setAccessToken(storedToken);
        });
        setState({
          user,
          isAuthenticated: true,
          isLoading: false,
        });
      } catch {
        // Invalid stored data, clear it
        localStorage.removeItem(STORAGE_KEY_USER);
        localStorage.removeItem(STORAGE_KEY_TOKEN);
        setState({ user: null, isAuthenticated: false, isLoading: false });
      }
    } else {
      setState({ user: null, isAuthenticated: false, isLoading: false });
    }
  }, []);

  // Auto-logout when the backend returns 401 (session token expired)
  useEffect(() => {
    const unsubscribe = onSessionExpired(() => {
      localStorage.removeItem(STORAGE_KEY_USER);
      localStorage.removeItem(STORAGE_KEY_TOKEN);
      setState({ user: null, isAuthenticated: false, isLoading: false });
      window.location.href = "/login";
    });
    return unsubscribe;
  }, []);

  const login = useCallback(async (credentials: LoginDto) => {
    setState((prev) => ({ ...prev, isLoading: true }));

    try {
      const response = await authService.login(credentials);

      // Store in localStorage for persistence
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(response.user));
      localStorage.setItem(STORAGE_KEY_TOKEN, response.accessToken);

      setState({
        user: response.user,
        isAuthenticated: true,
        isLoading: false,
      });

      return response.user;
    } catch (error) {
      setState({ user: null, isAuthenticated: false, isLoading: false });
      throw error;
    }
  }, []);

  const establishSession = useCallback(
    (accessToken: string, user: BackendUser) => {
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(user));
      localStorage.setItem(STORAGE_KEY_TOKEN, accessToken);
      apiClient.setAccessToken(accessToken);
      setState({ user, isAuthenticated: true, isLoading: false });
    },
    [],
  );

  const refreshUser = useCallback(async () => {
    try {
      const profile = await authService.getMe();
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(profile));
      setState((prev) => ({
        ...prev,
        user: profile,
        isAuthenticated: true,
      }));
      return profile;
    } catch {
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Ignore logout errors - still clear local state
    }

    // Clear localStorage
    localStorage.removeItem(STORAGE_KEY_USER);
    localStorage.removeItem(STORAGE_KEY_TOKEN);

    setState({
      user: null,
      isAuthenticated: false,
      isLoading: false,
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      login,
      establishSession,
      refreshUser,
      logout,
    }),
    [state, login, establishSession, refreshUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ─────────────────────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────────────────────

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
