import { useCallback, useEffect, useState } from 'react';
import {
  isIOSUserAgent,
  isStandaloneDisplayMode,
  type BeforeInstallPromptEvent,
} from '../utils/pwa';

let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let cachedInstalled = false;
const listeners = new Set<() => void>();
let globalListenersAttached = false;

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

export function initPWAInstallListeners(): void {
  if (typeof window === 'undefined' || globalListenersAttached) return;
  globalListenersAttached = true;

  const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
  cachedInstalled = isStandaloneDisplayMode(
    Boolean(mediaQuery?.matches),
    (window.navigator as unknown as { standalone?: boolean }).standalone,
  );

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    cachedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    cachedInstalled = true;
    cachedDeferredPrompt = null;
    notifyListeners();
  });

  mediaQuery?.addEventListener?.('change', (e) => {
    cachedInstalled = isStandaloneDisplayMode(
      e.matches,
      (window.navigator as unknown as { standalone?: boolean }).standalone,
    );
    notifyListeners();
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedDeferredPrompt,
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isStandaloneDisplayMode(
      Boolean(window.matchMedia?.('(display-mode: standalone)').matches),
      (window.navigator as unknown as { standalone?: boolean }).standalone,
    );
  });
  const [isIOS, setIsIOS] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isIOSUserAgent(window.navigator.userAgent, window.navigator.maxTouchPoints);
  });

  useEffect(() => {
    initPWAInstallListeners();

    const sync = () => {
      setDeferredPrompt(cachedDeferredPrompt);
      setIsInstalled(
        cachedInstalled ||
          isStandaloneDisplayMode(
            Boolean(window.matchMedia?.('(display-mode: standalone)').matches),
            (window.navigator as unknown as { standalone?: boolean }).standalone,
          ),
      );
      setIsIOS(isIOSUserAgent(window.navigator.userAgent, window.navigator.maxTouchPoints));
    };

    sync();
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    const promptEvent = cachedDeferredPrompt || deferredPrompt;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      cachedInstalled = true;
      cachedDeferredPrompt = null;
      notifyListeners();
      return true;
    }
    return false;
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}
