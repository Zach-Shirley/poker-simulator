import { useSyncExternalStore } from 'react';

const query = () => window.matchMedia('(max-width: 600px)');

/** True at phone widths; updates when the screen rotates or resizes. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = query();
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => query().matches,
  );
}
