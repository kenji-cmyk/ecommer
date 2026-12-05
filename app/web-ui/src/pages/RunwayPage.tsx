import { memo, useCallback } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { useStorefront } from '../components/StorefrontLayout';
import { Runway } from '../components/runway/Runway';
import '../styles/runway.css';

// The animation controller owns transforms, cloned models and picker DOM inside this boundary.
const AnimatedRunway = memo(Runway);

export default function RunwayPage() {
  const { user, requestSignIn } = useAuth();
  const { looks, error, retry, bag } = useStorefront();
  const authorizeAdd = useCallback(async () => Boolean(await requestSignIn()), [requestSignIn]);

  return <main>
    {error ? <div id="runway-status" role="status">{error} <button onClick={retry}>Try again</button></div>
      : looks === null ? <div id="runway-status" role="status">Loading runway…</div>
      : looks.length === 0 ? <div id="runway-status" role="status">There are no looks on the runway yet.</div>
      : <AnimatedRunway looks={looks} addToBag={bag.add} authorizeAdd={authorizeAdd} accountId={user?.id ?? null} />}
  </main>;
}
