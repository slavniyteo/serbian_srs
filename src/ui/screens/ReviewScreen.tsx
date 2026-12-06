import { useState } from 'preact/hooks';
import { navigate } from '../../app/router';
import { courseIndex } from '../../content';
import { formatSerbian } from '../../lib/translit';
import { dueCountSignal, progressSignal, scriptSignal } from '../../state/store';
import { useSub } from '../../state/useSub';
import { BottomNav } from '../components/BottomNav';
import { TopStatsBar } from '../components/TopStatsBar';
import { LessonScreen } from './LessonScreen';

export function ReviewScreen({ seed }: { seed?: string }) {
  const [activeSession, setActiveSession] = useState(false);
  const dueCount = useSub(dueCountSignal);
  const progress = useSub(progressSignal);
  const script = useSub(scriptSignal);

  if (activeSession || seed !== undefined) {
    return <LessonScreen mode={{ kind: 'review', seed }} />;
  }

  const seenCardEntries = Object.entries(progress.cards).filter(([, rec]) => rec.reps > 0);
  const sevenDaysAgo = Date.now() - 7 * 86_400_000;

  const recentMistakes = seenCardEntries
    .filter(([, rec]) => (rec.lastAgainAt ?? 0) >= sevenDaysAgo)
    .sort(([, a], [, b]) => (b.lastAgainAt ?? 0) - (a.lastAgainAt ?? 0))
    .slice(0, 12)
    .map(([id]) => {
      const w = courseIndex.wordsById.get(id);
      if (w) return { id, sr: w.sr, cyr: w.cyr, ru: w.ru };
      const s = courseIndex.sentencesById.get(id);
      if (s) return { id, sr: s.sr, cyr: s.cyr, ru: s.ru };
      return null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return (
    <div class="app-shell">
      <TopStatsBar />

      <main class="container">
        <h1 class="screen-title">Повторение</h1>

        {seenCardEntries.length === 0 ? (
          <section class="card">
            <h2>Пока нечего повторять</h2>
            <p style={{ color: 'var(--text-muted)', margin: '6px 0 14px' }}>
              Пройдите первый урок, чтобы слова и фразы появились в интервальных повторениях.
            </p>
            <button
              type="button"
              class="btn btn-success btn-full"
              onClick={() => navigate('/lesson/u00.l01')}
            >
              ПЕРЕЙТИ К ПЕРВОМУ УРОКУ
            </button>
          </section>
        ) : dueCount > 0 ? (
          <section class="card">
            <h2>Пора повторить: {dueCount}</h2>
            <p style={{ color: 'var(--text-muted)', margin: '6px 0 14px' }}>
              Короткая тренировка по словам и предложениям, у которых подошёл срок повторения FSRS.
            </p>
            <button
              type="button"
              class="btn btn-success btn-full"
              onClick={() => setActiveSession(true)}
            >
              НАЧАТЬ ПОВТОРЕНИЕ ({Math.min(15, dueCount)})
            </button>
          </section>
        ) : (
          <section class="card">
            <h2>Всё повторено 🎉</h2>
            <p style={{ color: 'var(--text-muted)', margin: '6px 0 14px' }}>
              На сейчас просроченных карточек нет. Можно закрепить самые свежие слова дополнительно.
            </p>
            <button type="button" class="btn btn-full" onClick={() => setActiveSession(true)}>
              ПОТРЕНИРОВАТЬСЯ ДОПОЛНИТЕЛЬНО
            </button>
          </section>
        )}

        {recentMistakes.length > 0 && (
          <section class="card">
            <h2>Недавние ошибки ({recentMistakes.length})</h2>
            <ul class="vocab-list">
              {recentMistakes.map((item) => (
                <li key={item.id}>
                  <strong>{formatSerbian(item.sr, script, item.cyr)}</strong>
                  <span>{item.ru}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <BottomNav />
    </div>
  );
}
