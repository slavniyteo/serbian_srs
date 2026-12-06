/**
 * Minimal typings for the parts of the Telegram Mini Apps API we use.
 * Reference: https://core.telegram.org/bots/webapps
 */

export type CloudStorageCallback<T> = (error: string | null, result?: T) => void;

export interface TgCloudStorage {
  setItem(key: string, value: string, callback?: CloudStorageCallback<boolean>): void;
  getItem(key: string, callback: CloudStorageCallback<string>): void;
  getItems(keys: string[], callback: CloudStorageCallback<Record<string, string>>): void;
  removeItem(key: string, callback?: CloudStorageCallback<boolean>): void;
  removeItems(keys: string[], callback?: CloudStorageCallback<boolean>): void;
  getKeys(callback: CloudStorageCallback<string[]>): void;
}

export interface TgThemeParams {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
  header_bg_color?: string;
  section_bg_color?: string;
  destructive_text_color?: string;
}

export interface TgBackButton {
  isVisible: boolean;
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

export interface TgHapticFeedback {
  impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
  notificationOccurred(type: 'error' | 'success' | 'warning'): void;
  selectionChanged(): void;
}

export interface TgWebApp {
  initData: string;
  version: string;
  platform: string;
  colorScheme: 'light' | 'dark';
  themeParams: TgThemeParams;
  isExpanded: boolean;
  viewportHeight: number;
  viewportStableHeight: number;
  ready(): void;
  expand(): void;
  close(): void;
  isVersionAtLeast(version: string): boolean;
  disableVerticalSwipes?: () => void;
  enableVerticalSwipes?: () => void;
  enableClosingConfirmation(): void;
  disableClosingConfirmation(): void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  onEvent(event: string, cb: () => void): void;
  offEvent(event: string, cb: () => void): void;
  openTelegramLink(url: string): void;
  openLink(url: string): void;
  BackButton: TgBackButton;
  HapticFeedback: TgHapticFeedback;
  CloudStorage: TgCloudStorage;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}
