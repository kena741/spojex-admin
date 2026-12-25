"use client";

import { useEffect, useState } from "react";
import { fbGet } from "@/components/football/shared";

/** Results of a football search endpoint as the admin types. `results` is null while loading or off. */
export function useFbSearch<T>(path: string, key: string, query: string, enabled: boolean) {
  const [state, setState] = useState<{ query: string; results: T[]; error: string | null } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const timer = window.setTimeout(() => {
      fbGet<Record<string, T[]>>(`${path}?q=${encodeURIComponent(query)}`)
        .then((d) => live && setState({ query, results: d[key] ?? [], error: null }))
        .catch((e: Error) => live && setState({ query, results: [], error: e.message }));
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [path, key, query, enabled]);
  const fresh = enabled && state?.query === query ? state : null;
  return { results: fresh?.results ?? null, error: fresh?.error ?? null };
}
