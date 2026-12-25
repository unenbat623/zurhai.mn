// Empty on the website, which shares its origin with the API. The mobile app sets VITE_API_URL when it is hosted elsewhere.
const API_URL = import.meta.env.VITE_API_URL ?? '';
const ADMIN_KEY = 'astra_admin_password';

/** Rejects with a message that can be shown to the user. */
export async function api<T>(path: string, options: { method?: 'POST' | 'DELETE'; body?: unknown; admin?: boolean } = {}): Promise<T> {
  let response: Response;
  let data: any;
  try {
    response = await fetch(`${API_URL}/api${path}`, {
      method: options.method,
      headers: {
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        // Encoded because a header cannot carry Cyrillic text.
        ...(options.admin ? { Authorization: `Bearer ${encodeURIComponent(adminPassword.get())}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    data = await response.json();
  } catch {
    throw new Error('Сервертэй холбогдож чадсангүй. Интернэтээ шалгаад дахин оролдоно уу.');
  }
  if (!response.ok) {
    if (options.admin && response.status === 401) adminPassword.set('');
    throw new Error(data?.error || 'Алдаа гарлаа. Дахин оролдоно уу.');
  }
  return data as T;
}

/** Kept until the tab is closed; the server checks it on every request. */
export const adminPassword = {
  get: () => sessionStorage.getItem(ADMIN_KEY) ?? '',
  set: (value: string) => (value ? sessionStorage.setItem(ADMIN_KEY, value) : sessionStorage.removeItem(ADMIN_KEY)),
};
