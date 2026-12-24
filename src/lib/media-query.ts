"use client";
import { useSyncExternalStore } from "react";

/** False on the server and until the page is alive. */
export const useMedia = (query: string) => useSyncExternalStore(
  (changed) => { const m = matchMedia(query); m.addEventListener("change", changed); return () => m.removeEventListener("change", changed); },
  () => matchMedia(query).matches, () => false);
