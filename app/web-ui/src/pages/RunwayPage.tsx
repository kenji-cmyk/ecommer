import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { fetchLooks, type Look } from "../api/catalog";
import { SiteHeader } from "../components/SiteHeader";
import { StylingBagDialog } from "../components/StylingBagDialog";
import { Runway } from "../components/runway/Runway";
import { useStylingBag } from "../hooks/useStylingBag";
import { useAuth } from '../auth/AuthProvider';
import "../styles/runway.css";

// The animation controller owns transforms, cloned models and picker DOM inside this boundary.
const AnimatedRunway = memo(Runway);

export default function RunwayPage() {
  const { user, requestSignIn } = useAuth();
  const [looks, setLooks] = useState<Look[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [bagOpen, setBagOpen] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetchLooks(controller.signal)
      .then(setLooks)
      .catch((error) => {
        if (!controller.signal.aborted)
          setError(
            error instanceof Error
              ? error.message
              : "The runway could not load.",
          );
      });
    return () => controller.abort();
  }, [attempt]);
  const products = useMemo(() => {
    const unique = new Map(
      looks?.flatMap((look) =>
        look.items.map((item) => [item.product.ID, item.product] as const),
      ),
    );
    return [...unique.values()];
  }, [looks]);
  const bag = useStylingBag(products, user?.id);
  const authorizeAdd = useCallback(async () => Boolean(await requestSignIn()), [requestSignIn]);

  return (
    <>
      <SiteHeader count={bag.count} onOpenBag={() => {
        requestSignIn().then(account => { if (account) setBagOpen(true); }).catch(e => setError(e.message));
      }} />
      <main>
        {error ? (
          <div id="runway-status" role="status">
            {error}{" "}
            <button onClick={() => setAttempt(attempt + 1)}>Try again</button>
          </div>
        ) : looks === null ? (
          <div id="runway-status" role="status">
            Loading runway…
          </div>
        ) : looks.length === 0 ? (
          <div id="runway-status" role="status">
            There are no looks on the runway yet.
          </div>
        ) : (
          <AnimatedRunway looks={looks} addToBag={bag.add} authorizeAdd={authorizeAdd} accountId={user?.id ?? null} />
        )}
      </main>
      <StylingBagDialog
        bag={bag}
        open={bagOpen}
        onClose={() => setBagOpen(false)}
      />
    </>
  );
}
