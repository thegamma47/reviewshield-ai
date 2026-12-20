"use client";
import { useSyncExternalStore } from "react";

// Only preference persisted: whether analyses are saved server-side. Default off (privacy).
const KEY = "reviewshield.store";
const listeners = new Set<() => void>();

export function setStoreResults(v: boolean) {
  localStorage.setItem(KEY, v ? "1" : "0");
  listeners.forEach((l) => l());
}

export function useStoreResults(): boolean {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => localStorage.getItem(KEY) === "1",
    () => false,
  );
}
