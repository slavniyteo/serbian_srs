import type { TgWebApp } from './telegram-types';

/** Returns the Telegram WebApp object only when actually running inside Telegram. */
export function getTelegram(): TgWebApp | null {
  const wa = typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;
  if (!wa || !wa.initData) return null;
  return wa;
}

export const isTelegram = (): boolean => getTelegram() !== null;

/** Whether Telegram CloudStorage is usable (Bot API >= 6.9). */
export function hasCloudStorage(): boolean {
  const tg = getTelegram();
  return !!tg && tg.isVersionAtLeast('6.9') && !!tg.CloudStorage;
}

/** One-time setup on app start. Safe to call outside Telegram (no-op). */
export function initTelegram(): void {
  const tg = getTelegram();
  if (!tg) return;
  tg.ready();
  tg.expand();
  // Prevent "swipe down to close" from interrupting lessons (Bot API 7.7+).
  if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes?.();
  applyTheme(tg);
  tg.onEvent('themeChanged', () => applyTheme(tg));
}

/** Maps Telegram theme params onto our CSS variables (background/text only; accents stay ours). */
function applyTheme(tg: TgWebApp): void {
  const root = document.documentElement;
  const p = tg.themeParams;
  root.dataset.theme = tg.colorScheme;
  const set = (name: string, value: string | undefined) => {
    if (value) root.style.setProperty(name, value);
  };
  set('--tg-bg', p.bg_color);
  set('--tg-text', p.text_color);
  set('--tg-hint', p.hint_color);
  set('--tg-secondary-bg', p.secondary_bg_color);
}

export function setClosingConfirmation(enabled: boolean): void {
  const tg = getTelegram();
  if (!tg) return;
  if (enabled) tg.enableClosingConfirmation();
  else tg.disableClosingConfirmation();
}

export function haptic(type: 'success' | 'error' | 'warning'): void {
  getTelegram()?.HapticFeedback.notificationOccurred(type);
}

/** Opens Telegram's "share" dialog with prepared text; falls back to clipboard in browser mode. */
export async function shareText(text: string): Promise<'shared' | 'copied'> {
  const tg = getTelegram();
  if (tg) {
    tg.openTelegramLink(
      `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodeURIComponent(text)}`,
    );
    return 'shared';
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}
