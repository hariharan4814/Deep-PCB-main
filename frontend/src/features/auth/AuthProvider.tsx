import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { getSession, loginSession, logoutSession } from "@/lib/api/endpoints";
import { session, type SessionSnapshot } from "@/lib/api/session";
import { queryKeys } from "@/lib/inspections/query-keys";

interface AuthContextValue {
  username: string | null;
  isAuthenticated: boolean;
  isCheckingSession: boolean;
  sessionError: unknown;
  retrySession: () => Promise<void>;
  login: (username: string, password: string) => Promise<{ username: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const SERVER_SNAPSHOT: SessionSnapshot = {
  checked: false,
  authenticated: false,
  username: null,
  csrfToken: null,
};

const getServerSnapshot = () => SERVER_SNAPSHOT;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot, getServerSnapshot);
  const [sessionError, setSessionError] = useState<unknown>(null);
  const [retrying, setRetrying] = useState(false);

  const checkSession = useCallback(async () => {
    setSessionError(null);
    setRetrying(true);
    try {
      const info = await getSession();
      queryClient.setQueryData(queryKeys.session, info);
    } catch (error) {
      setSessionError(error);
    } finally {
      setRetrying(false);
    }
  }, [queryClient]);

  useEffect(() => {
    if (!session.isChecked()) {
      void checkSession();
    }
  }, [checkSession]);

  useEffect(
    () =>
      session.subscribe(() => {
        if (!session.isAuthenticated()) {
          void queryClient.cancelQueries();
          queryClient.clear();
        }
      }),
    [queryClient],
  );

  const login = useCallback(
    async (username: string, password: string) => {
      const data = await loginSession({ username, password });
      setSessionError(null);
      queryClient.setQueryData(queryKeys.session, {
        authenticated: true,
        username: data.username,
        csrf_token: data.csrf_token,
      });
      return { username: data.username };
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } catch {
      // Session state is already cleared locally even if the server session had already expired.
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      username: snap.authenticated ? snap.username : null,
      isAuthenticated: snap.authenticated,
      isCheckingSession: !snap.checked && sessionError === null ? true : retrying,
      sessionError,
      retrySession: checkSession,
      login,
      logout,
    }),
    [
      snap.authenticated,
      snap.username,
      snap.checked,
      sessionError,
      retrying,
      checkSession,
      login,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
