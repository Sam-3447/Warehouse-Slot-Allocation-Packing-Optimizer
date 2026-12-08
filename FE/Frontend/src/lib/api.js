export const AUTH_KEY = 'optivault-auth-v3';
export const GRANT_PREFIX = 'optivault-grant-v3-';
export function savedAuth() {
  try {
    return JSON.parse(sessionStorage.getItem(AUTH_KEY) || localStorage.getItem(AUTH_KEY) || 'null');
  } catch {
    return null;
  }
}
export function clearSession() {
  for (const storage of [localStorage, sessionStorage])
    for (const key of Object.keys(storage))
      if (key.startsWith('optivault-') && key !== 'optivault-theme') storage.removeItem(key);
}
export class ApiError extends Error {
  constructor(message, status, data = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}
const pending = new Map();
export async function api(
  path,
  { method = 'GET', body, warehouseId, signal, token = savedAuth()?.token, idempotencyKey } = {}
) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const grant = warehouseId && sessionStorage.getItem(GRANT_PREFIX + warehouseId);
  if (grant) headers['X-Warehouse-Access'] = grant;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  let res;
  try {
    res = await fetch((import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + path, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: signal ?? AbortSignal.timeout(20000),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Check the connection and retry.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    if (res.status === 401 && !path.startsWith('/api/auth/'))
      window.dispatchEvent(new Event('optivault:unauthorized'));
    throw new ApiError(
      data.message ||
        (res.status === 429
          ? 'Too many attempts. Please wait before trying again.'
          : 'The request could not be completed.'),
      res.status,
      data
    );
  }
  return data;
}
export async function stockAction(action, warehouseId, body) {
  const path = '/api/warehouse/' + action,
    payload = { warehouseId, ...body };
  const identity = savedAuth()?.user?.email + path + JSON.stringify(payload);
  const storageKey = 'optivault-operation-v3-' + encodeURIComponent(identity);
  const key = pending.get(identity) || sessionStorage.getItem(storageKey) || crypto.randomUUID();
  sessionStorage.setItem(storageKey, key);
  pending.set(identity, key);
  try {
    const result = await api(path, {
      method: 'POST',
      body: payload,
      warehouseId,
      idempotencyKey: key,
    });
    if (result.success !== true || typeof result.message !== 'string' || !result.message.trim())
      throw new ApiError(
        'The server did not confirm the stock result. Retry the same operation.',
        0
      );
    pending.delete(identity);
    sessionStorage.removeItem(storageKey);
    window.dispatchEvent(new Event('optivault:data'));
    return result;
  } catch (err) {
    if (err.status && err.status < 500 && err.status !== 408) {
      pending.delete(identity);
      sessionStorage.removeItem(storageKey);
    }
    throw err;
  }
}
