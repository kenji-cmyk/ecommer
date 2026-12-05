import { apiOrigin } from './config';
import { sessionFetch } from './session';

export interface CartLine { id: string; quantity: number }
export interface Activity {
  ID: string; owner: string; kind: 'order' | 'deposit'; status: string;
  amount: number; createdAt: string;
  items: { variantID: string; name: string; size: string; quantity: number }[];
}

export async function shop<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await sessionFetch(new URL('/odata/v4/shop/' + path, apiOrigin), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json', 'X-Runway-Client': 'web' } : undefined,
    body: body && JSON.stringify(body), signal,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || 'Unable to complete this request.');
  return data.value;
}
