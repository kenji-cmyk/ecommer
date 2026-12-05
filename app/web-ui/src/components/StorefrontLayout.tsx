import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fetchLooks, type Look } from '../api/catalog';
import { useAuth } from '../auth/AuthProvider';
import { useStylingBag } from '../hooks/useStylingBag';
import { SiteHeader } from './SiteHeader';
import { StylingBagDialog } from './StylingBagDialog';

interface CatalogState {
  looks: Look[] | null;
  error: string;
  retry: () => void;
  bag: ReturnType<typeof useStylingBag>;
}

const StorefrontContext = createContext<CatalogState | null>(null);

export function useStorefront() {
  const value = useContext(StorefrontContext);
  if (!value) throw new Error('StorefrontLayout is required.');
  return value;
}

export default function StorefrontLayout({ children, activePage }: { children: ReactNode; activePage: 'runway' | 'wallet' }) {
  const { user, requestSignIn } = useAuth();
  const [looks, setLooks] = useState<Look[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [bagOpen, setBagOpen] = useState(false);
  const [bagError, setBagError] = useState('');

  useEffect(() => setBagOpen(false), [activePage]);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetchLooks(controller.signal).then(setLooks).catch(error => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'The catalog could not load.');
    });
    return () => controller.abort();
  }, [attempt]);

  const products = useMemo(() => [...new Map(looks?.flatMap(look =>
    look.items.map(item => [item.product.ID, item.product] as const),
  )).values()], [looks]);
  const bag = useStylingBag(products, user?.id);
  const retry = () => setAttempt(value => value + 1);

  return <StorefrontContext.Provider value={{ looks, error, retry, bag }}>
    <SiteHeader activePage={activePage} count={bag.count} bagOpen={bagOpen} onOpenBag={() => {
      setBagError('');
      requestSignIn().then(account => { if (account) setBagOpen(true); })
        .catch(error => setBagError(error instanceof Error ? error.message : 'Unable to open your cart.'));
    }} />
    {bagError && <p className="storefront-error" role="alert">{bagError}</p>}
    {children}
    <StylingBagDialog bag={bag} open={bagOpen && Boolean(user)} onClose={() => setBagOpen(false)}
      loading={looks === null && !error} error={error} onRetry={retry} />
  </StorefrontContext.Provider>;
}
