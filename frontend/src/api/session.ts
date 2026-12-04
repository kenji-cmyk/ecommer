import { apiOrigin } from './config';

export interface SessionUser {
  id: string;
  name: string;
  role: 'User' | 'Admin';
}

export async function sessionFetch(url: URL, options: RequestInit = {}) {
  const signal = options.signal
    ? AbortSignal.any([options.signal, AbortSignal.timeout(15_000)])
    : AbortSignal.timeout(15_000);
  const response = await fetch(url, { ...options, signal, credentials: 'include' });
  if (response.status === 401 && url.pathname.startsWith('/odata/')) {
    window.dispatchEvent(new Event('runway:unauthorized'));
  }
  return response;
}

async function authRequest(path: string, body?: object, signal?: AbortSignal) {
  const response = await sessionFetch(new URL('/auth/' + path, apiOrigin), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json', 'X-Runway-Client': 'web' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const data: { user: SessionUser | null; error?: string } = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to authenticate your account.');
  return data.user;
}

export const readSession = (signal: AbortSignal) => authRequest('me', undefined, signal);
export const login = (username: string, password: string) => authRequest('login', { username, password });
export const logout = () => authRequest('logout', {});
