import { useCallback, useEffect, useMemo, useState } from "react";
import type { Product } from "../api/catalog";
import type { BagItem } from "../lib/runway";

function readSavedEntries(storageKey: string): BagItem[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved
      .filter(
        (item) =>
          item &&
          Number.isSafeInteger(item.id) &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0 &&
          item.quantity <= 20,
      )
      .slice(0, 50);
  } catch {
    return [];
  }
}

export function useStylingBag(products: Product[], userId: string) {
  const storageKey = `runway-styling-bag-v4:${userId}`;
  const [savedEntries, setEntries] = useState(() => readSavedEntries(storageKey));
  const [message, setMessage] = useState("");
  const catalog = useMemo(
    () =>
      new Map(
        products.flatMap((product) =>
          product.variants
            .filter((variant) => variant.available)
            .map(
              (variant) => [Number(variant.ID), { product, variant }] as const,
            ),
        ),
      ),
    [products],
  );
  const entries = useMemo(
    () => savedEntries.filter((entry) => catalog.has(entry.id)),
    [savedEntries, catalog],
  );

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(savedEntries));
    } catch {
      /* Keep the bag for this session. */
    }
  }, [savedEntries, storageKey]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 2500);
    return () => window.clearTimeout(timer);
  }, [message]);

  const add = useCallback(
    async (items: BagItem[]) => {
      if (!items.every((item) => catalog.has(item.id) && item.quantity === 1)) {
        throw new Error("Please choose an available size.");
      }
      setEntries((previous) => {
        const next = previous.map((entry) => ({ ...entry }));
        for (const item of items) {
          const existing = next.find((entry) => entry.id === item.id);
          if (existing) existing.quantity = Math.min(20, existing.quantity + 1);
          else next.push({ ...item });
        }
        return next;
      });
      setMessage(
        items.length === 1
          ? "Piece saved to your styling bag"
          : "Look saved to your styling bag",
      );
    },
    [catalog],
  );

  return {
    add,
    message,
    rows: entries.map((entry) => ({ ...entry, ...catalog.get(entry.id)! })),
    count: entries.reduce((sum, entry) => sum + entry.quantity, 0),
    remove: (id: number) =>
      setEntries((previous) => previous.filter((entry) => entry.id !== id)),
  };
}

export type StylingBag = ReturnType<typeof useStylingBag>;
