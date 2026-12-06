/**
 * In-memory Django session state and CSRF token.
 * No passwords, session IDs, or secrets are persisted in browser storage.
 */
export type SessionEndReason = "signed-out" | "expired";

export interface SessionSnapshot {
  checked: boolean;
  authenticated: boolean;
  username: string | null;
  csrfToken: string | null;
}

type Listener = () => void;

let state: SessionSnapshot = {
  checked: false,
  authenticated: false,
  username: null,
  csrfToken: null,
};
let endReason: SessionEndReason | null = null;
const listeners = new Set<Listener>();

function notify() {
  for (const listener of [...listeners]) listener();
}

export const session = {
  getSnapshot: (): SessionSnapshot => state,
  isChecked: (): boolean => state.checked,
  isAuthenticated: (): boolean => state.authenticated,
  getUsername: (): string | null => state.username,
  getCsrfToken: (): string | null => state.csrfToken,

  setFromServer(next: {
    authenticated: boolean;
    username: string | null;
    csrfToken: string | null;
  }) {
    state = {
      checked: true,
      authenticated: next.authenticated,
      username: next.authenticated ? next.username : null,
      csrfToken: next.csrfToken,
    };
    if (next.authenticated) endReason = null;
    notify();
  },

  setCsrfToken(csrfToken: string | null) {
    state = { ...state, csrfToken };
    notify();
  },

  clear(reason: SessionEndReason = "signed-out", csrfToken: string | null = null) {
    const wasAuthenticated = state.authenticated;
    state = {
      checked: true,
      authenticated: false,
      username: null,
      csrfToken: csrfToken ?? state.csrfToken,
    };
    if (wasAuthenticated || reason === "expired") {
      endReason = reason;
    }
    notify();
  },

  /** Reset completely (for tests). */
  reset() {
    state = {
      checked: false,
      authenticated: false,
      username: null,
      csrfToken: null,
    };
    endReason = null;
    notify();
  },

  /** Returns why the last session ended, once. */
  consumeEndReason(): SessionEndReason | null {
    const reason = endReason;
    endReason = null;
    return reason;
  },

  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
