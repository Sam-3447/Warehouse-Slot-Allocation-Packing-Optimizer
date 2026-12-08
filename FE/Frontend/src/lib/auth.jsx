import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, savedAuth, clearSession, AUTH_KEY } from './api';
import { signInDestination } from './account';
import PageState from '../components/PageState';
const AuthContext = createContext(null);
export const destination = (role) =>
  role === 'platform-admin' ? '/platform' : role === 'supervisor' ? '/warehouses' : '/company';
export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [auth, setAuth] = useState(savedAuth),
    [ready, setReady] = useState(false),
    [sessionError, setSessionError] = useState(null),
    [revision, setRevision] = useState(0),
    [sessionRole, setSessionRole] = useState(() => savedAuth()?.user?.role);
  function logout(options = {}) {
    const role = auth?.user?.role || sessionRole;
    const token = savedAuth()?.token;
    if (options.remote !== false && token)
      api('/api/auth/logout', { method: 'POST', token }).catch(() => {});
    clearSession();
    setSessionRole(role);
    if (options.expired) sessionStorage.setItem('optivault-session-ended', '1');
    setAuth(null);
    setReady(true);
    setSessionError(null);
    if (options.redirect) navigate(signInDestination(role), { replace: true });
  }
  function login(result, remember = false) {
    clearSession();
    const next = { user: result.user, token: result.token };
    setSessionRole(result.user.role);
    (remember ? localStorage : sessionStorage).setItem(AUTH_KEY, JSON.stringify(next));
    setAuth(next);
    setReady(false);
    setSessionError(null);
  }
  useEffect(() => {
    let active = true;
    if (!auth?.token) {
      setReady(true);
      return;
    }
    setReady(false);
    setSessionError(null);
    api('/api/auth/me', { token: auth.token })
      .then((data) => {
        if (!active) return;
        setAuth((previous) => ({ ...previous, user: data.user }));
        setReady(true);
      })
      .catch((error) => {
        if (!active) return;
        if ([401, 403].includes(error.status)) logout({ remote: false, expired: true });
        else {
          setSessionError(error);
          setReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, [auth?.token, revision]);
  useEffect(() => {
    const invalid = () => logout({ remote: false, expired: true });
    const storage = (event) => {
      if (event.key === AUTH_KEY) {
        setAuth(savedAuth());
        setReady(false);
      }
    };
    window.addEventListener('optivault:unauthorized', invalid);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener('optivault:unauthorized', invalid);
      window.removeEventListener('storage', storage);
    };
  }, [auth?.user?.role, sessionRole]);
  return (
    <AuthContext.Provider
      value={{
        user: auth?.user,
        sessionRole,
        ready,
        login,
        logout,
        sessionError,
        retrySession: () => setRevision((value) => value + 1),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
export function Protected({ roles, children }) {
  const { user, ready, sessionRole, sessionError, retrySession, logout } = useAuth(),
    location = useLocation();
  if (!ready)
    return (
      <div className="app-loading" role="status">
        Checking your session…
      </div>
    );
  if (!user)
    return (
      <Navigate
        to={signInDestination(roles.includes(sessionRole) ? sessionRole : roles[0])}
        state={{
          from: location.pathname + location.search + location.hash,
          workspaceReturn: location.state?.workspaceReturn,
        }}
        replace
      />
    );
  if (sessionError)
    return (
      <PageState
        title="Session check unavailable"
        error="We could not verify your session. Check your connection and try again."
      >
        <button onClick={retrySession}>Retry session check</button>
        <button onClick={() => logout({ redirect: true })}>Sign out</button>
      </PageState>
    );
  if (!roles.includes(user.role)) return <Navigate to={destination(user.role)} replace />;
  return children;
}
