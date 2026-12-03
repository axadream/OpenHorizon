const UPDATE_CHECK_MS = 60 * 60 * 1000;

/**
 * Ask the browser to look for a new service worker hourly, when the app becomes visible
 * again and when it comes back online. A new build only waits; nothing reloads here.
 * Returns a cleanup function.
 */
export function scheduleUpdateChecks(registration: Pick<ServiceWorkerRegistration, 'update'>): () => void {
  const check = () => {
    // Offline the request rejects; the next trigger tries again.
    registration.update().catch(() => {});
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') check();
  };

  const timer = window.setInterval(check, UPDATE_CHECK_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('online', check);

  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('online', check);
  };
}
