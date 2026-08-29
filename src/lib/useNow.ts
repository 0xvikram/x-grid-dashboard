"use client";

import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  const id = setInterval(onChange, 30_000);
  return () => clearInterval(id);
}

/** Snapshot must be stable between ticks or React re-renders forever. */
const snapshot = () => Math.floor(Date.now() / 60_000) * 60_000;
const serverSnapshot = () => 0;

/**
 * The current minute, read as the external mutable value it is. Reading the
 * clock during render is impure, and it also leaves "synced 5m ago" frozen at
 * whatever it said the last time something else happened to re-render.
 */
export function useNowMinute(): number {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
