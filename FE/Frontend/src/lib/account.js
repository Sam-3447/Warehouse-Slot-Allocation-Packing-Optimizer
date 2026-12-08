export const APPLICATION_KEY = 'optivault-application-v3';
export function applicationToken() {
  return sessionStorage.getItem(APPLICATION_KEY) || '';
}
export function saveApplicationToken(token) {
  sessionStorage.setItem(APPLICATION_KEY, token);
}
export function clearApplicationToken() {
  sessionStorage.removeItem(APPLICATION_KEY);
}

export const signInDestination = (role) =>
  role === 'platform-admin'
    ? '/platform/signin'
    : '/signin?role=' + (role === 'supervisor' ? 'supervisor' : 'company-admin');

export function workspaceReturn(role, candidate) {
  const fallback =
    role === 'platform-admin' ? '/platform' : role === 'supervisor' ? '/warehouses' : '/company';
  const safe = returnDestination(role, candidate);
  return safe.split(/[?#]/)[0] === fallback ? safe : fallback;
}

export function returnDestination(role, candidate) {
  const fallback =
    role === 'platform-admin' ? '/platform' : role === 'supervisor' ? '/warehouses' : '/company';
  if (
    typeof candidate !== 'string' ||
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    /[\\\r\n]/.test(candidate)
  )
    return fallback;
  try {
    const url = new URL(candidate, window.location.origin);
    if (url.origin !== window.location.origin) return fallback;
    const path = url.pathname;
    const allowed =
      role === 'platform-admin'
        ? path === '/platform' || path.startsWith('/warehouses/')
        : role === 'supervisor'
          ? path === '/warehouses' || path.startsWith('/warehouses/')
          : path === '/company' || path.startsWith('/warehouses/');
    return allowed ? url.pathname + url.search + url.hash : fallback;
  } catch {
    return fallback;
  }
}
