import { apiOrigin } from './config';
import { sessionFetch } from './session';

export interface CartLine { id: string; quantity: number }
export interface Activity {
  ID: string; owner: string; kind: 'order' | 'deposit' | 'payment' | 'refund'; status: string;
  amount: number; createdAt: string;
  orderID: string | null; paymentPlan: 'deposit' | 'full'; depositAmount: number;
  paidAmount: number; refundedAmount: number; reason: string | null;
  requestedBy: string | null; processedBy: string | null; processedAt: string | null;
  items: { variantID: string; name: string; size: string; quantity: number; unitCents: number }[];
}

export interface CheckoutQuote { totalCents: number; depositCents: number; depositPercent: number }
export interface WalletEntry {
  ID: string; kind: 'opening' | 'deposit' | 'payment' | 'refund'; amount: number;
  activityID: string | null; balanceAfter: number; createdAt: string;
}

export async function shop<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await sessionFetch(new URL('/odata/v4/shop/' + path, apiOrigin), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json', 'X-Runway-Client': 'web' } : undefined,
    body: body && JSON.stringify(body), signal,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || 'Unable to complete this request.');
  return Object.hasOwn(data, 'value') ? data.value : data;
}

// Retain the request ID after a network failure so retrying cannot duplicate a payment or order.
export async function submitShopRequest(userId: string, path: 'checkout' | 'deposit' | 'requestPayment' | 'requestRefund', body: object) {
  const storageKey = 'runway-request:' + userId + ':' + path;
  const fingerprint = JSON.stringify(body);
  const previous = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
  const ID = previous?.fingerprint === fingerprint ? previous.ID : crypto.randomUUID();
  sessionStorage.setItem(storageKey, JSON.stringify({ ID, fingerprint }));
  await shop(path, { ...body, ID });
  sessionStorage.removeItem(storageKey);
}
