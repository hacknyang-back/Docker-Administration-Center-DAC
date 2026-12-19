// Tiny global store (no state library).
import { useSyncExternalStore } from 'react';

export function store<T>(init: T) {
  let v = init; const subs = new Set<() => void>();
  return {
    get: () => v,
    set: (n: T | ((p: T) => T)) => { v = typeof n === 'function' ? (n as (p: T) => T)(v) : n; subs.forEach((f) => f()); },
    use: () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => v),
  };
}
