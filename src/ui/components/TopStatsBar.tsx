import { useState } from 'preact/hooks';
import {
  settingsSignal,
  streakSignal,
  syncInfoSignal,
  todayXpSignal,
  triggerManualSync,
} from '../../state/store';
import { useSub } from '../../state/useSub';

export function TopStatsBar() {
  const streak = useSub(streakSignal);
  const todayXp = useSub(todayXpSignal);
  const goal = useSub(settingsSignal).dailyGoal;
  const sync = useSub(syncInfoSignal);
  const [showSyncPopover, setShowSyncPopover] = useState(false);

  const ratio = Math.min(1, todayXp / goal);
  const circumference = 2 * Math.PI * 10;
  const dashOffset = circumference * (1 - ratio);

  const syncIcon =
    sync.status === 'synced'
      ? '☁️'
      : sync.status === 'syncing'
        ? '⟳'
        : sync.status === 'error' || sync.status === 'update_required'
          ? '⚠️'
          : '💾';

  return (
    <>
      {sync.status === 'update_required' && (
        <div class="update-banner" role="alert">
          Доступна новая версия данных. Закройте и заново откройте Mini App.
        </div>
      )}

      <header class="top-stats-bar">
        <div
          class={`stat-chip ${streak.activeToday ? 'streak-active' : 'streak-idle'}`}
          title="Серия дней подряд"
        >
          <span aria-hidden="true">🔥</span>
          <strong>{streak.current}</strong>
        </div>

        <div class="stat-chip" title="Дневная цель опыта">
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill="none" stroke="var(--border)" stroke-width="3" />
            <circle
              cx="12"
              cy="12"
              r="10"
              fill="none"
              stroke={ratio >= 1 ? 'var(--success)' : 'var(--accent)'}
              stroke-width="3"
              stroke-linecap="round"
              stroke-dasharray={circumference}
              stroke-dashoffset={dashOffset}
              transform="rotate(-90 12 12)"
            />
          </svg>
          <strong>
            {todayXp}/{goal} XP
          </strong>
        </div>

        <div class="sync-chip-wrap">
          <button
            type="button"
            class="sync-chip"
            aria-label="Статус синхронизации"
            onClick={() => setShowSyncPopover((v) => !v)}
          >
            {syncIcon}
          </button>
          {showSyncPopover && (
            <div class="sync-popover">
              <div class="sync-popover-title">
                {sync.status === 'synced' && 'Облако Telegram синхронизировано'}
                {sync.status === 'syncing' && 'Идёт синхронизация…'}
                {sync.status === 'local_only' && 'Хранение локально на устройстве'}
                {sync.status === 'error' && `Ошибка: ${sync.errorMessage ?? 'неизвестно'}`}
                {sync.status === 'update_required' && sync.errorMessage}
              </div>
              {sync.lastSyncedAt && (
                <div class="sync-popover-time">
                  Обновлено: {new Date(sync.lastSyncedAt).toLocaleTimeString('ru-RU')}
                </div>
              )}
              {sync.status !== 'local_only' && (
                <button
                  type="button"
                  class="btn btn-small"
                  style={{ marginTop: '8px', width: '100%' }}
                  onClick={() => void triggerManualSync()}
                >
                  Синхронизировать
                </button>
              )}
            </div>
          )}
        </div>
      </header>
    </>
  );
}
