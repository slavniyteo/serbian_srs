import { useEffect, useRef, useState } from 'preact/hooks';
import { navigate } from '../../app/router';
import { course } from '../../content';
import { formatSerbian } from '../../lib/translit';
import {
  continueTargetSignal,
  progressSignal,
  scriptSignal,
  unlockedLessonsSignal,
} from '../../state/store';
import { useSub } from '../../state/useSub';
import { BottomNav } from '../components/BottomNav';
import { TopStatsBar } from '../components/TopStatsBar';

const ZIGZAG_OFFSETS = [0, 44, 0, -44] as const;

export function PathScreen() {
  const progress = useSub(progressSignal);
  const unlocked = useSub(unlockedLessonsSignal);
  const continueTarget = useSub(continueTargetSignal);
  const script = useSub(scriptSignal);

  const currentLessonId = continueTarget.kind === 'lesson' ? continueTarget.lessonId : null;
  const [openLessonId, setOpenLessonId] = useState<string | null>(null);
  const currentNodeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    currentNodeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, []);

  return (
    <div class="app-shell">
      <TopStatsBar />

      <main class="container path-main">
        {course.units.map((unit, uIdx) => (
          <section key={unit.id} class="unit-block">
            <div class={`unit-banner unit-banner-${uIdx % 3}`}>
              <div>
                <div class="unit-kicker">
                  ЮНИТ {uIdx + 1}
                  {unit.textbookRef ? ` · ${unit.textbookRef}` : ''}
                </div>
                <h2 class="unit-title">
                  {formatSerbian(unit.title.sr, script, unit.title.cyr)} — {unit.title.ru}
                </h2>
              </div>
              <button
                type="button"
                class="unit-guide-btn"
                title="Грамматическая справка юнита"
                onClick={() => navigate(`/guide/${unit.id}`)}
              >
                📖 Справка
              </button>
            </div>

            <div class="lesson-path">
              {unit.lessons.map((lesson, lIdx) => {
                const isUnlocked = unlocked.get(lesson.id) ?? false;
                const lp = progress.lessons[lesson.id];
                const completions = lp?.completions ?? 0;
                const isCurrent = lesson.id === currentLessonId;
                const isDone = completions > 0;
                const offset = ZIGZAG_OFFSETS[lIdx % ZIGZAG_OFFSETS.length]!;
                const isOpen = openLessonId === lesson.id;

                const statusClass = !isUnlocked
                  ? 'node-locked'
                  : isCurrent
                    ? 'node-current'
                    : isDone
                      ? 'node-done'
                      : 'node-open';

                const icon = !isUnlocked ? '🔒' : isCurrent ? '★' : isDone ? '✓' : '▶';

                return (
                  <div
                    key={lesson.id}
                    ref={isCurrent ? currentNodeRef : undefined}
                    class="lesson-node-wrap"
                  >
                    <div class="lesson-node-shift" style={{ transform: `translateX(${offset}px)` }}>
                      <button
                        type="button"
                        class={`lesson-node ${statusClass}`}
                        aria-label={`${lesson.title}${!isUnlocked ? ' (закрыт)' : ''}`}
                        onClick={() => setOpenLessonId(isOpen ? null : lesson.id)}
                      >
                        <span class="lesson-node-icon">{icon}</span>
                        {completions > 1 && <span class="lesson-node-count">×{completions}</span>}
                      </button>
                      <div class="lesson-node-caption">{lesson.title}</div>
                    </div>

                    {isOpen && (
                      <div class="lesson-popover">
                        <div class="lesson-popover-title">{lesson.title}</div>
                        <div class="lesson-popover-meta">
                          {lesson.words.length} слов и фраз
                          {completions > 0
                            ? ` · Пройден ${completions} раз (лучшая точность ${Math.round((lp?.bestAccuracy ?? 0) * 100)}%)`
                            : ' · Новый урок'}
                        </div>
                        {isUnlocked ? (
                          <button
                            type="button"
                            class="btn btn-success btn-full"
                            style={{ marginTop: '10px' }}
                            onClick={() => navigate(`/lesson/${lesson.id}`)}
                          >
                            {completions > 0 ? 'ПОВТОРИТЬ УРОК' : 'НАЧАТЬ'}
                          </button>
                        ) : (
                          <div class="lesson-locked-hint">
                            Пройдите предыдущий урок, чтобы открыть этот (или включите «Открыть все
                            уроки» в Профиле).
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </main>

      <BottomNav />
    </div>
  );
}
