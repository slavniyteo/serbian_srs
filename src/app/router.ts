import { signal } from '@preact/signals-core';
import { getTelegram } from '../platform/telegram';

export type Route =
  | { name: 'path' }
  | { name: 'review'; seed?: string }
  | { name: 'profile' }
  | { name: 'lesson'; lessonId: string; seed?: string }
  | { name: 'guide'; unitId: string }
  | { name: 'debug' };

export function parseHash(hash: string): Route {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const [pathname = '/', queryString = ''] = raw.split('?');
  const params = new URLSearchParams(queryString);
  const seed = params.get('seed') ?? undefined;
  const parts = pathname.split('/').filter(Boolean);

  if (parts[0] === 'lesson' && parts[1]) {
    return { name: 'lesson', lessonId: decodeURIComponent(parts[1]), seed };
  }
  if (parts[0] === 'review') {
    return { name: 'review', seed };
  }
  if (parts[0] === 'profile' || parts[0] === 'stats' || parts[0] === 'settings') {
    return { name: 'profile' };
  }
  if (parts[0] === 'guide' && parts[1]) {
    return { name: 'guide', unitId: decodeURIComponent(parts[1]) };
  }
  if (parts[0] === 'debug') {
    return { name: 'debug' };
  }
  return { name: 'path' };
}

export const routeSignal = signal<Route>(
  typeof window !== 'undefined' ? parseHash(window.location.hash) : { name: 'path' },
);

export function navigate(hashPath: string): void {
  const normalized = hashPath.startsWith('#') ? hashPath : `#${hashPath}`;
  routeSignal.value = parseHash(normalized);
  if (typeof window !== 'undefined' && window.location.hash !== normalized) {
    window.location.hash = normalized;
  }
}

let routerInitialized = false;

export function initRouter(onTelegramBack?: () => boolean): void {
  if (routerInitialized || typeof window === 'undefined') return;
  routerInitialized = true;

  const syncFromWindow = () => {
    const next = parseHash(window.location.hash);
    routeSignal.value = next;

    const tg = getTelegram();
    if (tg) {
      const showBack = next.name === 'guide' || next.name === 'debug' || next.name === 'lesson';
      if (showBack) tg.BackButton.show();
      else tg.BackButton.hide();
    }
  };

  window.addEventListener('hashchange', syncFromWindow);
  syncFromWindow();

  const tg = getTelegram();
  if (tg) {
    tg.BackButton.onClick(() => {
      if (onTelegramBack && onTelegramBack()) return;
      navigate('/');
    });
  }
}
