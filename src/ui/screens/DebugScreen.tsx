import { SmokePage } from '../../app/SmokePage';
import { navigate } from '../../app/router';
import { course } from '../../content';
import { progressSignal, recordLessonCompletion } from '../../state/store';
import { useSub } from '../../state/useSub';

export function DebugScreen() {
  const progress = useSub(progressSignal);

  return (
    <div>
      <div class="container" style={{ paddingBottom: 0 }}>
        <div class="subpage-header">
          <button type="button" class="btn btn-ghost btn-small" onClick={() => navigate('/')}>
            ← На главную
          </button>
          <span class="subpage-subtitle">Отладка (#/debug)</span>
        </div>

        <section class="card">
          <h2>Быстрый запуск уроков</h2>
          {course.units.map((u) => (
            <div key={u.id} style={{ marginBottom: '12px' }}>
              <strong style={{ fontSize: '14px' }}>
                {u.id}: {u.title.sr} — {u.title.ru}
              </strong>
              <div class="btn-row" style={{ marginTop: '6px' }}>
                {u.lessons.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    class="btn btn-small"
                    onClick={() => navigate(`/lesson/${l.id}?seed=1`)}
                  >
                    {l.id} (seed=1)
                  </button>
                ))}
                {u.lessons.map((l) => (
                  <button
                    key={`${l.id}-done`}
                    type="button"
                    class="btn btn-ghost btn-small"
                    onClick={() =>
                      void recordLessonCompletion({
                        lessonId: l.id,
                        accuracy: 1,
                        itemOutcomes: l.words.map((w) => ({
                          itemId: w.id,
                          outcome: 'good',
                          onlyRecognition: false,
                        })),
                      })
                    }
                  >
                    ✓ Зачесть {l.id}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>

        <section class="card">
          <h2>Карточки FSRS ({Object.keys(progress.cards).length})</h2>
          <pre style={{ fontSize: '11px', overflowX: 'auto', maxHeight: '220px', margin: 0 }}>
            {JSON.stringify(progress.cards, null, 2)}
          </pre>
        </section>
      </div>

      <SmokePage />
    </div>
  );
}
