import { useEffect, useRef } from 'react';

/**
 * Automatically acquires Screen Wake Lock while any audio source is active,
 * re-acquires on visibilitychange back to foreground, and releases when idle.
 */
export function useWakeLock(isActive: boolean): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const activeRef = useRef(isActive);
  activeRef.current = isActive;

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator) || !navigator.wakeLock) {
      return;
    }

    let cancelled = false;

    const acquire = async () => {
      if (cancelled || !activeRef.current) return;
      if (document.visibilityState !== 'visible') return;
      if (sentinelRef.current && !sentinelRef.current.released) return;

      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (cancelled || !activeRef.current) {
          await sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
          }
        });
      } catch {
        // Ignore wake lock rejection (low battery, browser policy, etc.)
      }
    };

    const release = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // Ignore
        }
      }
    };

    if (isActive) {
      void acquire();
    } else {
      void release();
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && activeRef.current) {
        void acquire();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void release();
    };
  }, [isActive]);
}
