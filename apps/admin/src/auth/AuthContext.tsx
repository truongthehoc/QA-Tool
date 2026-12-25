import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { DataResponse, LoginRequest, LoginResponse, UserDTO } from '@it-tool/shared';
import {
  apiFetch,
  getStoredToken,
  registerUnauthorizedHandler,
  setStoredToken,
} from '../api/client';

type AuthUser = Pick<UserDTO, 'id' | 'username' | 'email' | 'role'>;

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  login: (payload: LoginRequest) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(logout);
    return () => registerUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let active = true;
    const existingToken = getStoredToken();
    if (!existingToken) {
      setIsLoading(false);
      return;
    }

    apiFetch<DataResponse<UserDTO>>('/auth/me')
      .then((res) => {
        if (!active) return;
        setUser({
          id: res.data.id,
          username: res.data.username,
          email: res.data.email,
          role: res.data.role,
        });
      })
      .catch(() => {
        if (!active) return;
        logout();
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [logout]);

  const login = useCallback(async (payload: LoginRequest) => {
    const res = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: payload,
      skipAuth: true,
      skipUnauthorizedRedirect: true,
    });
    setStoredToken(res.access_token);
    setToken(res.access_token);
    setUser(res.user);
  }, []);

  const value = useMemo(
    () => ({ user, token, isLoading, login, logout }),
    [user, token, isLoading, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
