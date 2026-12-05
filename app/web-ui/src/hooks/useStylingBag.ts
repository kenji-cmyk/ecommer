import { useCallback, useEffect, useMemo, useState } from "react";
import type { Product } from "../api/catalog";
import type { BagItem } from "../lib/runway";

function readSavedEntries(storageKey: string | null): BagItem[] {
  if (!storageKey) return [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved
      .filter(
        (item) =>
          item &&
          (typeof item.id === 'string' || Number.isSafeInteger(item.id)) &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0 &&
          item.quantity <= 20,
      )
      .slice(0, 50)
      .map(item => ({ ...item, id: String(item.id) }));
  } catch {
    return [];
  }
}

export function useStylingBag(products: Product[], userId?: string) {
  const storageKey = userId ? `runway-styling-bag-v4:${userId}` : null;
  const [saved, setSaved] = useState(() => ({ storageKey, entries: readSavedEntries(storageKey) }));
  // Reset account-owned state before children commit when sign-in changes identity.
  if (saved.storageKey !== storageKey) {
    setSaved({ storageKey, entries: readSavedEntries(storageKey) });
  }
  const savedEntries = saved.storageKey === storageKey ? saved.entries : [];
  const [message, setMessage] = useState("");
  const catalog = useMemo(
    () =>
      new Map(
        products.flatMap((product) =>
          product.variants

            .map(
              (variant) => [variant.ID, { product, variant }] as const,
            ),
        ),
      ),
    [products],
  );
  useEffect(() => {
    if (!catalog.size) return;
    setSaved(previous => {
      if (previous.storageKey !== storageKey) return previous;
      let changed = false;
      const entries = previous.entries.map(entry => {
        if (catalog.has(entry.id)) return entry;
        const matches = [...catalog.keys()].filter(id => /^\d+\.0$/.test(id) && id.slice(0, -2) === entry.id);
        if (matches.length !== 1) return entry;
        changed = true;
        return { ...entry, id: matches[0] };
      });
      return changed ? { ...previous, entries } : previous;
    });
  }, [catalog, storageKey]);
  const entries = useMemo(
    () => savedEntries.filter(entry => catalog.has(entry.id)),
    [savedEntries, catalog],
  );

  useEffect(() => {
    if (!storageKey || saved.storageKey !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(savedEntries));
    } catch {
      /* Keep the bag for this session. */
    }
  }, [savedEntries, storageKey, saved.storageKey]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 2500);
    return () => window.clearTimeout(timer);
  }, [message]);

  const add = useCallback(
    async (items: BagItem[]) => {
      if (!storageKey) throw new Error('Please sign in to add pieces to your styling bag.');
      if (!items.every((item) => catalog.get(item.id)?.variant.available && item.quantity === 1)) {
        throw new Error("Please choose an available size.");
      }
      setSaved((previous) => {
        const current = previous.storageKey === storageKey ? previous.entries : readSavedEntries(storageKey);
        const next = current.map((entry) => ({ ...entry }));
        for (const item of items) {
          const existing = next.find((entry) => entry.id === item.id);
          if (existing) existing.quantity = Math.min(20, existing.quantity + 1);
          else next.push({ ...item });
        }
        return { storageKey, entries: next };
      });
      setMessage(
        items.length === 1
          ? "Piece saved to your styling bag"
          : "Look saved to your styling bag",
      );
    },
    [catalog, storageKey],
  );

  return {
    add,
    message,
    rows: entries.map((entry) => ({ ...entry, ...catalog.get(entry.id)! })),
    count: entries.reduce((sum, entry) => sum + entry.quantity, 0),
    completeOrder: (items: BagItem[]) => {
      const purchased = new Map(items.map(entry => [entry.id, entry.quantity]));
      setSaved(previous => previous.storageKey !== storageKey ? previous : {
        storageKey,
        entries: previous.entries.map(entry => ({
          ...entry, quantity: entry.quantity - (purchased.get(entry.id) ?? 0),
        })).filter(entry => entry.quantity > 0),
      });
    },
    setQuantity: (id: string, quantity: number) => setSaved(previous => ({
      ...previous, entries: previous.entries.map(entry => entry.id === id ? { ...entry, quantity } : entry),
    })),
    remove: (id: string) =>
      setSaved(previous => ({ ...previous, entries: previous.entries.filter(entry => entry.id !== id) })),
  };
}

export type StylingBag = ReturnType<typeof useStylingBag>;
