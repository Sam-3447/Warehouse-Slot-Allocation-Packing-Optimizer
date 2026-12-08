import { beforeEach, expect, it, vi } from 'vitest';
beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
});
it('preserves an uncertain operation key across a module reload and retry', async () => {
  const first = await import('./api');
  sessionStorage.setItem(
    first.AUTH_KEY,
    JSON.stringify({ token: 'token', user: { email: 'test@example.invalid' } })
  );
  let key;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      key = options.headers['Idempotency-Key'];
      throw new TypeError('connection dropped');
    })
  );
  await expect(
    first.stockAction('allocate', 'WH-TEST', { item: { sku: 'SKU-1' } })
  ).rejects.toMatchObject({ status: 0 });
  expect(Object.keys(sessionStorage).some((k) => k.startsWith('optivault-operation-v3-'))).toBe(
    true
  );
  vi.resetModules();
  const second = await import('./api');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      expect(options.headers['Idempotency-Key']).toBe(key);
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, message: 'Already saved' }),
      };
    })
  );
  await expect(
    second.stockAction('allocate', 'WH-TEST', { item: { sku: 'SKU-1' } })
  ).resolves.toMatchObject({ message: 'Already saved' });
  expect(Object.keys(sessionStorage).some((k) => k.startsWith('optivault-operation-v3-'))).toBe(
    false
  );
});
it('drops an operation key after a definitive validation rejection', async () => {
  const api = await import('./api');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ success: false, message: 'Invalid item' }),
    }))
  );
  await expect(
    api.stockAction('allocate', 'WH-TEST', { item: { sku: 'BAD' } })
  ).rejects.toMatchObject({ status: 400 });
  expect(Object.keys(sessionStorage).some((k) => k.startsWith('optivault-operation-v3-'))).toBe(
    false
  );
});
it('retains the operation key when an HTTP success does not contain a confirmed stock result', async () => {
  const api = await import('./api');
  let attempt = 0,
    firstKey;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      const key = options.headers['Idempotency-Key'];
      if (!firstKey) firstKey = key;
      else expect(key).toBe(firstKey);
      attempt++;
      return {
        ok: true,
        status: 200,
        json: async () =>
          attempt === 1 ? {} : { success: true, message: 'Previously saved receipt' },
      };
    })
  );
  await expect(
    api.stockAction('allocate', 'WH-TEST', { item: { sku: 'SKU-1' } })
  ).rejects.toMatchObject({ status: 0 });
  expect(Object.keys(sessionStorage).some((key) => key.startsWith('optivault-operation-v3-'))).toBe(
    true
  );
  await expect(
    api.stockAction('allocate', 'WH-TEST', { item: { sku: 'SKU-1' } })
  ).resolves.toHaveProperty('message', 'Previously saved receipt');
});
it.each([408, 503])('preserves the same stock operation key after HTTP %i', async (status) => {
  const api = await import('./api');
  let attempt = 0,
    key;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      attempt++;
      if (attempt === 1) key = options.headers['Idempotency-Key'];
      else expect(options.headers['Idempotency-Key']).toBe(key);
      return {
        ok: attempt > 1,
        status: attempt === 1 ? status : 200,
        json: async () =>
          attempt === 1
            ? { message: 'Result unavailable' }
            : { success: true, message: 'Receipt confirmed' },
      };
    })
  );
  await expect(
    api.stockAction('allocate', 'WH-TEST', { item: { sku: 'SKU-1' } })
  ).rejects.toHaveProperty('status', status);
  await expect(
    api.stockAction('allocate', 'WH-TEST', { item: { sku: 'SKU-1' } })
  ).resolves.toHaveProperty('message', 'Receipt confirmed');
});
