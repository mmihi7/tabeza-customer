'use client';

import { useEffect, useState } from 'react';

export default function PWAUpdateManager() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    let cancelled = false;
    let registration: ServiceWorkerRegistration | null = null;
    const onControllerChange = () => window.location.reload();
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    const inspectRegistration = (reg: ServiceWorkerRegistration) => {
      registration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) setWaitingWorker(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            setWaitingWorker(reg.waiting ?? installing);
          }
        });
      });
    };

    void (async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration('/') ??
          await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        if (cancelled) return;
        inspectRegistration(reg);
        await reg.update();
        if (reg.waiting && navigator.serviceWorker.controller) setWaitingWorker(reg.waiting);
      } catch (error) {
        console.warn('[PWA] Update check failed:', error);
      }
    })();

    const interval = window.setInterval(() => {
      if (registration) void registration.update().catch((error) => console.warn('[PWA] Update check failed:', error));
    }, 6 * 60 * 60 * 1000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  const applyUpdate = () => {
    if (!waitingWorker) return;
    setUpdating(true);
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    window.setTimeout(() => window.location.reload(), 2000);
  };

  if (!waitingWorker) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl p-4 shadow-xl" style={{ background: '#F5F5F5', border: '1px solid rgba(0,0,0,0.15)' }}>
      <h4 className="mb-1 text-sm font-semibold" style={{ color: '#1a1a1a' }}>Tabeza update ready</h4>
      <p className="mb-3 text-xs" style={{ color: '#6B6B6B' }}>Update the app now for the latest version.</p>
      <button type="button" onClick={applyUpdate} disabled={updating} className="rounded-lg px-3 py-2 text-sm font-semibold" style={{ background: '#FF0000', color: '#fff' }}>
        {updating ? 'Updating…' : 'Update now'}
      </button>
    </div>
  );
}
