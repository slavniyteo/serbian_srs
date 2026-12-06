import type { ReadonlySignal } from '@preact/signals-core';
import { useEffect, useState } from 'preact/hooks';

/** Subscribes a Preact component to a `@preact/signals-core` signal using standard hooks. */
export function useSub<T>(sig: ReadonlySignal<T>): T {
  const [, bump] = useState(0);
  useEffect(() => {
    // Sync once on mount in case signal changed between render and effect setup, then subscribe.
    let mounted = true;
    const unsub = sig.subscribe(() => {
      if (mounted) bump((n) => (n + 1) % 1_000_000);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [sig]);
  return sig.value;
}
