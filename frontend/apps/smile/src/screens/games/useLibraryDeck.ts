import { useCallback, useEffect, useState } from "react";
import { api, type LibraryEntry } from "../../lib/api";

/** Loads a fresh randomized pack from /api/library/{collection}/random with clean reshuffling. */
export function useLibraryDeck(collection: string, category?: string, count = 16) {
  const [items, setItems] = useState<LibraryEntry[]>([]);
  const [cursor, setCursor] = useState(0);
  const [loading, setLoading] = useState(false);

  const loadPack = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.libraryRandom(collection, { category, count });
      if (res.items.length) {
        setItems(res.items);
        setCursor(0);
      }
    } catch {
      /* offline or transient failure falls back gracefully */
    } finally {
      setLoading(false);
    }
  }, [collection, category, count]);

  useEffect(() => {
    void loadPack();
  }, [loadPack]);

  const drawNext = useCallback((): LibraryEntry | null => {
    if (!items.length) return null;
    const item = items[cursor % items.length];
    const nextIdx = cursor + 1;
    setCursor(nextIdx);
    if (nextIdx >= items.length) {
      void loadPack();
    }
    return item;
  }, [items, cursor, loadPack]);

  return { items, current: items[cursor % Math.max(1, items.length)] ?? null, drawNext, reload: loadPack, loading };
}
