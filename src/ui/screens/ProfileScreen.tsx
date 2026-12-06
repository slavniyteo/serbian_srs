import { useState } from 'preact/hooks';
import { navigate } from '../../app/router';
import { course } from '../../content';
import { xpForDate } from '../../engine/xp';
import { shiftISODate, toLocalISODate } from '../../lib/dates';
import { isTelegram, shareText } from '../../platform/telegram';
import {
  allValidItemIds,
  exportProgressJson,
  importProgressJson,
  learnedCountSignal,
  markReportsSent,
  pendingReportsSignal,
  progressSignal,
  resetAllProgress,
  settingsSignal,
  streakSignal,
  syncInfoSignal,
  totalXpSignal,
  triggerManualSync,
  updateSettings,
} from '../../state/store';
import { useSub } from '../../state/useSub';
import type { DailyGoalXp } from '../../state/types';
import { BottomNav } from '../components/BottomNav';
import { TopStatsBar } from '../components/TopStatsBar';

const DAILY_GOALS: readonly DailyGoalXp[] = [10, 20, 30, 50];

export function ProfileScreen() {
  const progress = useSub(progressSignal);
  const settings = useSub(settingsSignal);
  const streak = useSub(streakSignal);
  const lifetimeXp = useSub(totalXpSignal);
  const learnedCount = useSub(learnedCountSignal);
  const sync = useSub(syncInfoSignal);
  const pendingReports = useSub(pendingReportsSignal);

  const [importText, setImportText] = useState('');
  const [showImportBox, setShowImportBox] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);
  const [versionTaps, setVersionTaps] = useState(0);

  const totalLessons = course.units.reduce((acc, u) => acc + u.lessons.length, 0);
  const completedLessons = course.units.reduce(
    (acc, u) =>
      acc + u.lessons.filter((l) => (progress.lessons[l.id]?.completions ?? 0) >= 1).length,
    0,
  );

  const today = toLocalISODate();

  // Last 7 days XP bars
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const date = shiftISODate(today, -(6 - i));
    const xp = xpForDate(progress.xp, date);
    const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString('ru-RU', {
      weekday: 'short',
    });
    return { date, xp, weekday };
  });
  const maxWeekXp = Math.max(settings.dailyGoal, ...last7Days.map((d) => d.xp), 10);

  // 8-week (56-day) activity heatmap
  const calendarDays = Array.from({ length: 56 }, (_, i) => {
    const date = shiftISODate(today, -(55 - i));
    const xp = xpForDate(progress.xp, date);
    const level = xp === 0 ? 0 : xp >= settings.dailyGoal ? 2 : 1;
    return { date, xp, level };
  });

  const handleExport = async () => {
    const json = exportProgressJson();
    try {
      await navigator.clipboard.writeText(json);
      setFeedbackMsg('JSON прогресса скопирован в буфер обмена ✓');
    } catch {
      setFeedbackMsg('Подготовлен файл резервной копии');
    }

    if (!isTelegram()) {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `srpski-backup-${today}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleImport = async () => {
    try {
      await importProgressJson(importText);
      setImportText('');
      setShowImportBox(false);
      setFeedbackMsg('Прогресс успешно объединён ✓');
    } catch (err) {
      setFeedbackMsg(`Ошибка импорта: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleShareReports = async () => {
    if (pendingReports.length === 0) return;
    const lines = [
      `🇷🇸 Srpski — замечания к проверке (${pendingReports.length}):`,
      ...pendingReports.map(
        (r, i) =>
          `${i + 1}. [${r.lessonId} / ${r.exerciseKind}] Задание: «${r.prompt}»\n   Мой ответ: «${r.userAnswer}»\n   Ожидалось: «${r.expectedAnswer}»`,
      ),
    ];
    const mode = await shareText(lines.join('\n\n'));
    await markReportsSent(pendingReports.map((r) => r.id));
    setFeedbackMsg(
      mode === 'shared'
        ? 'Открыто окно отправки в Telegram ✓'
        : 'Отчёт скопирован в буфер обмена ✓',
    );
  };

  return (
    <div class="app-shell">
      <TopStatsBar />

      <main class="container">
        <h1 class="screen-title">Профиль</h1>

        {feedbackMsg && <div class="toast-banner">{feedbackMsg}</div>}

        <section class="card">
          <h2>Статистика</h2>
          <div class="stats-summary-grid">
            <div class="stat-box">
              <div class="stat-box-val">🔥 {streak.current}</div>
              <div class="stat-box-lbl">Стрик (рекорд: {streak.best})</div>
            </div>
            <div class="stat-box">
              <div class="stat-box-val">⚡ {lifetimeXp}</div>
              <div class="stat-box-lbl">Всего XP</div>
            </div>
            <div class="stat-box">
              <div class="stat-box-val">
                📚 {learnedCount}/{allValidItemIds.size}
              </div>
              <div class="stat-box-lbl">Закреплено в памяти</div>
            </div>
            <div class="stat-box">
              <div class="stat-box-val">
                ✅ {completedLessons}/{totalLessons}
              </div>
              <div class="stat-box-lbl">Уроков пройдено</div>
            </div>
          </div>

          <h3 class="sub-heading">Опыт за 7 дней</h3>
          <div class="week-bars">
            {last7Days.map((d) => {
              const hPct = Math.round((d.xp / maxWeekXp) * 100);
              return (
                <div key={d.date} class="week-bar-col" title={`${d.date}: ${d.xp} XP`}>
                  <div class="week-bar-val">{d.xp > 0 ? d.xp : ''}</div>
                  <div class="week-bar-track">
                    <div
                      class={`week-bar-fill ${d.xp >= settings.dailyGoal ? 'bar-goal-met' : ''}`}
                      style={{ height: `${Math.max(d.xp > 0 ? 10 : 0, hPct)}%` }}
                    />
                  </div>
                  <div class="week-bar-day">{d.weekday}</div>
                </div>
              );
            })}
          </div>

          <h3 class="sub-heading">Активность за 8 недель</h3>
          <div class="heatmap-grid" aria-label="Календарь активности за 8 недель">
            {calendarDays.map((c) => (
              <div
                key={c.date}
                class={`heat-cell heat-${c.level}`}
                title={`${c.date}: ${c.xp} XP`}
              />
            ))}
          </div>
        </section>

        <section class="card">
          <h2>Настройки обучения</h2>

          <div class="setting-row">
            <span>Дневная цель</span>
            <div class="segmented">
              {DAILY_GOALS.map((g) => (
                <button
                  key={g}
                  type="button"
                  class={`seg-btn ${settings.dailyGoal === g ? 'seg-active' : ''}`}
                  onClick={() => void updateSettings({ dailyGoal: g })}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div class="setting-row">
            <span>Письменность сербского</span>
            <div class="segmented">
              <button
                type="button"
                class={`seg-btn ${settings.script === 'lat' ? 'seg-active' : ''}`}
                onClick={() => void updateSettings({ script: 'lat' })}
              >
                Latinica
              </button>
              <button
                type="button"
                class={`seg-btn ${settings.script === 'cyr' ? 'seg-active' : ''}`}
                onClick={() => void updateSettings({ script: 'cyr' })}
              >
                Ћирилица
              </button>
            </div>
          </div>

          <label class="setting-toggle">
            <span>Звуковые эффекты</span>
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) =>
                void updateSettings({ soundEnabled: (e.target as HTMLInputElement).checked })
              }
            />
          </label>

          <label class="setting-toggle">
            <span>Открыть все уроки (без блокировок)</span>
            <input
              type="checkbox"
              checked={settings.unlockAll}
              onChange={(e) =>
                void updateSettings({ unlockAll: (e.target as HTMLInputElement).checked })
              }
            />
          </label>
        </section>

        {pendingReports.length > 0 && (
          <section class="card">
            <h2>Замечания к проверке ({pendingReports.length})</h2>
            <ul class="vocab-list">
              {pendingReports.map((r) => (
                <li key={r.id}>
                  <strong>«{r.userAnswer}»</strong>
                  <span>ожидалось: {r.expectedAnswer}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              class="btn btn-full"
              style={{ marginTop: '10px' }}
              onClick={() => void handleShareReports()}
            >
              ОТПРАВИТЬ В TELEGRAM
            </button>
          </section>
        )}

        <section class="card">
          <h2>Синхронизация и резервная копия</h2>
          <dl class="kv-list">
            <dt>Статус</dt>
            <dd>
              {sync.status === 'synced' && 'Облако Telegram синхронизировано ✓'}
              {sync.status === 'syncing' && 'Синхронизируется…'}
              {sync.status === 'local_only' && 'Локальный режим (браузер)'}
              {sync.status === 'error' && `Ошибка: ${sync.errorMessage ?? ''}`}
              {sync.status === 'update_required' && 'Нужен перезапуск приложения'}
            </dd>
            {sync.lastSyncedAt && (
              <>
                <dt>Последняя</dt>
                <dd>{new Date(sync.lastSyncedAt).toLocaleString('ru-RU')}</dd>
              </>
            )}
          </dl>

          <div class="btn-row">
            {sync.status !== 'local_only' && (
              <button type="button" class="btn btn-small" onClick={() => void triggerManualSync()}>
                Синхронизировать сейчас
              </button>
            )}
            <button type="button" class="btn btn-small" onClick={() => void handleExport()}>
              Экспорт прогресса
            </button>
            <button
              type="button"
              class="btn btn-ghost btn-small"
              onClick={() => setShowImportBox((v) => !v)}
            >
              Импорт…
            </button>
          </div>

          {showImportBox && (
            <div style={{ marginTop: '12px' }}>
              <textarea
                class="type-input"
                rows={4}
                placeholder="Вставьте скопированный JSON прогресса…"
                value={importText}
                onInput={(e) => setImportText((e.target as HTMLTextAreaElement).value)}
              />
              <button
                type="button"
                class="btn btn-success btn-small"
                style={{ marginTop: '8px' }}
                disabled={!importText.trim()}
                onClick={() => void handleImport()}
              >
                Объединить прогресс
              </button>
            </div>
          )}
        </section>

        <section class="card">
          <h2>Опасная зона</h2>
          {resetStep === 0 && (
            <button type="button" class="btn btn-ghost btn-small" onClick={() => setResetStep(1)}>
              Сбросить весь прогресс
            </button>
          )}
          {resetStep === 1 && (
            <div>
              <p style={{ margin: '0 0 8px', fontSize: '14px' }}>
                Точно сбросить уроки, стрик и карточки повторений?
              </p>
              <div class="btn-row">
                <button
                  type="button"
                  class="btn btn-ghost btn-small"
                  onClick={() => setResetStep(0)}
                >
                  Отмена
                </button>
                <button
                  type="button"
                  class="btn btn-danger btn-small"
                  onClick={() => setResetStep(2)}
                >
                  Да, продолжить
                </button>
              </div>
            </div>
          )}
          {resetStep === 2 && (
            <div>
              <p class="badge-warn" style={{ margin: '0 0 8px', fontSize: '14px' }}>
                Последнее подтверждение: данные будут очищены и на устройстве, и в облаке.
              </p>
              <div class="btn-row">
                <button
                  type="button"
                  class="btn btn-ghost btn-small"
                  onClick={() => setResetStep(0)}
                >
                  Отмена
                </button>
                <button
                  type="button"
                  class="btn btn-danger btn-small"
                  onClick={() => {
                    void resetAllProgress();
                    setResetStep(0);
                    setFeedbackMsg('Прогресс сброшен');
                  }}
                >
                  СБРОСИТЬ НАВСЕГДА
                </button>
              </div>
            </div>
          )}
        </section>

        <footer class="version-footer">
          <button
            type="button"
            class="version-tap"
            onClick={() => {
              const next = versionTaps + 1;
              if (next >= 7) {
                setVersionTaps(0);
                navigate('/debug');
              } else {
                setVersionTaps(next);
              }
            }}
          >
            Srpski v0.1.0 · {course.units.length} юнита, {totalLessons} уроков
          </button>
        </footer>
      </main>

      <BottomNav />
    </div>
  );
}
