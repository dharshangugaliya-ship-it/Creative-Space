import type { ThemeMode } from '../shared/types';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function isIOSUserAgent(userAgent: string, maxTouchPoints = 0): boolean {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return true;
  // iPadOS 13+ reports MacIntel with touch points
  return /macintosh/.test(ua) && maxTouchPoints > 1;
}

export function isStandaloneDisplayMode(
  matchesStandalone: boolean,
  navigatorStandalone?: boolean,
): boolean {
  return Boolean(matchesStandalone || navigatorStandalone === true);
}

export function getThemeBarColor(theme: ThemeMode, prefersDark = false): string {
  if (theme === 'aesthetic') return '#1E3226';
  if (theme === 'blush') return '#F9F4F4';
  if (theme === 'linen') return '#FAF7F2';
  const useDark = theme === 'dark' || (theme === 'system' && prefersDark);
  return useDark ? '#020617' : '#f8fafc';
}

export function canShowHeaderInstallButton(opts: {
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
}): boolean {
  if (opts.isInstalled) return false;
  return opts.isInstallable || opts.isIOS;
}
