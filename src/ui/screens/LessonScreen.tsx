import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { navigate } from '../../app/router';
import { course, courseIndex } from '../../content';
import { checkChoice, checkFreeText, checkWordBank } from '../../engine/checker';
import { generateLessonExercises, generateReviewExercises } from '../../engine/generator';
import {
  advanceSession,
  createSession,
  currentExercise,
  sessionProgress,
  skipCurrentExercise,
  submitSessionAnswer,
  summarizeSession,
  type LessonSummary,
  type SessionState,
} from '../../engine/session';
import { selectReviewItemIds } from '../../engine/srs';
import type { Exercise } from '../../engine/types';
import { createRng } from '../../lib/rng';
import { formatSerbian } from '../../lib/translit';
import { playFeedbackSound } from '../../platform/sound';
import { haptic, setClosingConfirmation } from '../../platform/telegram';
import {
  addAnswerReport,
  allValidItemIds,
  progressSignal,
  recordLessonCompletion,
  recordPartialSessionSrs,
  recordReviewCompletion,
  scriptSignal,
  settingsSignal,
  streakSignal,
  todayXpSignal,
} from '../../state/store';
import { useSub } from '../../state/useSub';
import { FeedbackSheet } from '../components/FeedbackSheet';
import { ChooseView } from '../exercises/ChooseView';
import { FillBlankView } from '../exercises/FillBlankView';
import { MatchPairsView } from '../exercises/MatchPairsView';
import { TypeInView } from '../exercises/TypeInView';
import { WordBankView } from '../exercises/WordBankView';

export type SessionRunnerMode =
  { kind: 'lesson'; lessonId: string; seed?: string } | { kind: 'review'; seed?: string };

function formatDuration(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

function canonicalAnswerForSkip(ex: Exercise): string {
  switch (ex.kind) {
    case 'intro':
    case 'choose':
      return ex.answer;
    case 'fill_blank':
      return ex.canonicalFilled;
    case 'word_bank':
    case 'type_in':
      return ex.canonicalAnswer;
    case 'match_pairs':
      return ex.pairs.map((p) => `${p.sr} — ${p.ru}`).join('; ');
  }
}

function answerLanguageOf(ex: Exercise): 'sr' | 'ru' {
  switch (ex.kind) {
    case 'intro':
      return 'ru';
    case 'choose':
      return ex.optionsLang;
    case 'word_bank':
      return ex.tilesLang;
    case 'type_in':
      return ex.answerLang;
    case 'fill_blank':
    case 'match_pairs':
      return 'sr';
  }
}

export function LessonScreen({ mode }: { mode: SessionRunnerMode }) {
  const rngRef = useRef(createRng(mode.seed ?? Date.now()));
  const script = useSub(scriptSignal);
  const settings = useSub(settingsSignal);
  const todayXp = useSub(todayXpSignal);
  const streak = useSub(streakSignal);

  const initialExercises = useMemo(() => {
    const rng = createRng(mode.seed ?? Date.now());
    rngRef.current = rng;
    const progress = progressSignal.peek();

    const seenWords = course.units.flatMap((u) =>
      u.lessons
        .filter((l) => (progress.lessons[l.id]?.completions ?? 0) >= 1)
        .flatMap((l) => l.words),
    );
    const allCourseNames = [
      ...new Set(course.units.flatMap((u) => u.lessons.flatMap((l) => l.names))),
    ];

    if (mode.kind === 'lesson') {
      const lesson = courseIndex.lessonsById.get(mode.lessonId);
      if (!lesson) return [];
      const level = progress.lessons[lesson.id]?.completions ?? 0;
      const dueIds = selectReviewItemIds(progress.cards, allValidItemIds, Date.now(), 6);
      const lessonItemSet = new Set([
        ...lesson.words.map((w) => w.id),
        ...lesson.sentences.map((s) => s.id),
      ]);
      const reviewWords = dueIds
        .filter((id) => !lessonItemSet.has(id))
        .map((id) => courseIndex.wordsById.get(id))
        .filter((x): x is NonNullable<typeof x> => !!x);
      const reviewSentences = dueIds
        .filter((id) => !lessonItemSet.has(id))
        .map((id) => courseIndex.sentencesById.get(id))
        .filter((x): x is NonNullable<typeof x> => !!x);

      return generateLessonExercises({
        lesson,
        seenWords,
        reviewWords,
        reviewSentences,
        level,
        rng,
      });
    }

    // SRS Review mode
    const selectedIds = selectReviewItemIds(progress.cards, allValidItemIds, Date.now(), 15);
    const dueWords = selectedIds
      .map((id) => courseIndex.wordsById.get(id))
      .filter((x): x is NonNullable<typeof x> => !!x);
    const dueSentences = selectedIds
      .map((id) => courseIndex.sentencesById.get(id))
      .filter((x): x is NonNullable<typeof x> => !!x);
    const fallbackWords =
      seenWords.length > 0 ? seenWords : (course.units[0]?.lessons[0]?.words ?? []);

    return generateReviewExercises({
      dueWords:
        dueWords.length > 0 || dueSentences.length > 0 ? dueWords : fallbackWords.slice(0, 6),
      dueSentences,
      allKnownWords: fallbackWords,
      names: allCourseNames,
      rng,
    });
  }, [mode.kind, mode.kind === 'lesson' ? mode.lessonId : '', mode.seed]);

  const [session, setSession] = useState<SessionState | null>(() =>
    initialExercises.length > 0 ? createSession(initialExercises) : null,
  );
  const [choiceVal, setChoiceVal] = useState<string | null>(null);
  const [pickedTileIndices, setPickedTileIndices] = useState<number[]>([]);
  const [typedVal, setTypedVal] = useState<string>('');
  const [showExitModal, setShowExitModal] = useState(false);
  const [completionInfo, setCompletionInfo] = useState<{
    earnedXp: number;
    summary: LessonSummary;
  } | null>(null);
  const [showMistakes, setShowMistakes] = useState(false);
  const savedCompletionRef = useRef(false);

  const ex = session ? currentExercise(session) : null;

  // Reset per-exercise input controls whenever the active exercise changes.
  useEffect(() => {
    setChoiceVal(null);
    setPickedTileIndices([]);
    setTypedVal('');
  }, [ex?.id, session?.queue.length]);

  useEffect(() => {
    setClosingConfirmation(true);
    return () => setClosingConfirmation(false);
  }, []);

  // Persist completion once when session transitions to `finished`.
  useEffect(() => {
    if (!session || session.status !== 'finished' || savedCompletionRef.current) return;
    savedCompletionRef.current = true;
    const summary = summarizeSession(session);
    playFeedbackSound('complete', settings.soundEnabled);
    haptic('success');

    void (async () => {
      const res =
        mode.kind === 'lesson'
          ? await recordLessonCompletion({
              lessonId: mode.lessonId,
              accuracy: summary.accuracy,
              itemOutcomes: summary.itemOutcomes,
            })
          : await recordReviewCompletion({
              itemOutcomes: summary.itemOutcomes,
            });
      setCompletionInfo({ earnedXp: res.earnedXp, summary });
    })();
  }, [session, mode, settings.soundEnabled]);

  const canCheck = useMemo(() => {
    if (!ex || !session || session.status !== 'answering') return false;
    switch (ex.kind) {
      case 'intro':
      case 'choose':
      case 'fill_blank':
        return choiceVal !== null;
      case 'word_bank':
        return pickedTileIndices.length > 0;
      case 'type_in':
        return typedVal.trim().length > 0;
      case 'match_pairs':
        return false; // Auto-completes when all pairs are matched
    }
  }, [ex, session, choiceVal, pickedTileIndices.length, typedVal]);

  const handleCheck = () => {
    if (!session || !ex || session.status !== 'answering') return;

    let res;
    let userDisplay = '';

    switch (ex.kind) {
      case 'intro':
      case 'choose': {
        if (!choiceVal) return;
        userDisplay = choiceVal;
        res = checkChoice(choiceVal, ex.answer);
        break;
      }
      case 'fill_blank': {
        if (!choiceVal) return;
        userDisplay = choiceVal;
        res = checkChoice(choiceVal, ex.answer, ex.canonicalFilled);
        break;
      }
      case 'word_bank': {
        if (pickedTileIndices.length === 0) return;
        const selectedTiles = pickedTileIndices.map((idx) => ex.tiles[idx] ?? '');
        userDisplay = selectedTiles.join(' ');
        res = checkWordBank(selectedTiles, ex.acceptedAnswers, ex.tilesLang);
        break;
      }
      case 'type_in': {
        if (!typedVal.trim()) return;
        userDisplay = typedVal.trim();
        res = checkFreeText(typedVal, ex.acceptedAnswers, ex.answerLang);
        break;
      }
      case 'match_pairs':
        return;
    }

    if (res.correct) {
      playFeedbackSound('correct', settings.soundEnabled);
      haptic('success');
    } else {
      playFeedbackSound('wrong', settings.soundEnabled);
      haptic('error');
    }

    setSession(submitSessionAnswer(session, res, userDisplay));
  };

  const handleSkip = () => {
    if (!session || !ex || session.status !== 'answering') return;
    playFeedbackSound('wrong', settings.soundEnabled);
    haptic('error');
    setSession(skipCurrentExercise(session, canonicalAnswerForSkip(ex)));
  };

  const handleNext = () => {
    if (!session || session.status !== 'checked') return;
    setSession(advanceSession(session, rngRef.current));
  };

  // Global Enter key support for checking and continuing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || showExitModal) return;
      if (session?.status === 'checked') {
        e.preventDefault();
        handleNext();
      } else if (session?.status === 'answering' && ex?.kind !== 'type_in' && canCheck) {
        e.preventDefault();
        handleCheck();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!session || initialExercises.length === 0) {
    return (
      <main class="container">
        <div class="card">
          <h2>Урок не найден</h2>
          <button type="button" class="btn" onClick={() => navigate('/')}>
            На главную
          </button>
        </div>
      </main>
    );
  }

  if (session.status === 'finished') {
    const summary = completionInfo?.summary ?? summarizeSession(session);
    const earnedXp = completionInfo?.earnedXp ?? 10;
    const goal = settings.dailyGoal;
    const goalPct = Math.min(100, Math.round((todayXp / goal) * 100));

    return (
      <main class="container results-screen">
        <div class="results-hero">
          <div class="results-trophy" aria-hidden="true">
            🎉
          </div>
          <h1>{mode.kind === 'lesson' ? 'Урок пройден!' : 'Повторение завершено!'}</h1>
        </div>

        <div class="results-stats-grid">
          <div class="stat-pill">
            <span class="stat-pill-label">Опыт</span>
            <strong class="stat-pill-val">⚡ +{earnedXp} XP</strong>
          </div>
          <div class="stat-pill">
            <span class="stat-pill-label">Точность</span>
            <strong class="stat-pill-val">🎯 {Math.round(summary.accuracy * 100)}%</strong>
          </div>
          <div class="stat-pill">
            <span class="stat-pill-label">Время</span>
            <strong class="stat-pill-val">⏱ {formatDuration(summary.elapsedMs)}</strong>
          </div>
        </div>

        <section class="card">
          <div class="goal-row">
            <span>Дневная цель</span>
            <strong>
              {todayXp} / {goal} XP
            </strong>
          </div>
          <div class="progress-track" style={{ marginTop: '8px' }}>
            <div class="progress-fill" style={{ width: `${goalPct}%` }} />
          </div>
          <div class="streak-banner">🔥 Стрик: {streak.current} дн.</div>
        </section>

        {summary.mistakes.length > 0 && (
          <section class="card">
            <button
              type="button"
              class="mistakes-toggle"
              onClick={() => setShowMistakes((v) => !v)}
            >
              <span>Ошибки в уроке ({summary.mistakes.length})</span>
              <span>{showMistakes ? '▲' : '▼'}</span>
            </button>
            {showMistakes && (
              <ul class="mistakes-list">
                {summary.mistakes.map((m) => (
                  <li key={m.exerciseId}>
                    <div class="mistake-prompt">{formatSerbian(m.prompt, script)}</div>
                    <div class="mistake-bad">Ваш ответ: {m.userAnswer}</div>
                    <div class="mistake-good">
                      Верно: {formatSerbian(m.canonicalAnswer, script)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <button
          type="button"
          class="btn btn-success btn-full"
          style={{ marginTop: '12px' }}
          onClick={() => navigate('/')}
        >
          ПРОДОЛЖИТЬ
        </button>
      </main>
    );
  }

  const pct = Math.round(sessionProgress(session) * 100);
  const isChecked = session.status === 'checked';

  return (
    <div class="lesson-layout">
      <header class="lesson-topbar">
        <button
          type="button"
          class="icon-close"
          aria-label="Выйти из урока"
          onClick={() => setShowExitModal(true)}
        >
          ✕
        </button>
        <div
          class="progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div class="progress-fill" style={{ width: `${pct}%` }} />
        </div>
      </header>

      <main class="lesson-main">
        {ex && (ex.kind === 'intro' || ex.kind === 'choose') && (
          <ChooseView
            exercise={ex}
            selected={choiceVal}
            disabled={isChecked}
            script={script}
            onSelect={setChoiceVal}
          />
        )}

        {ex && ex.kind === 'word_bank' && (
          <WordBankView
            exercise={ex}
            pickedIndices={pickedTileIndices}
            disabled={isChecked}
            script={script}
            onPickBankIndex={(idx) => setPickedTileIndices((prev) => [...prev, idx])}
            onRemovePickedAt={(pos) =>
              setPickedTileIndices((prev) => prev.filter((_, i) => i !== pos))
            }
          />
        )}

        {ex && ex.kind === 'match_pairs' && (
          <MatchPairsView
            exercise={ex}
            disabled={isChecked}
            script={script}
            onMismatch={() => {
              playFeedbackSound('wrong', settings.soundEnabled);
              haptic('error');
            }}
            onAllMatched={(hadMistake) => {
              playFeedbackSound('correct', settings.soundEnabled);
              haptic('success');
              setSession(
                submitSessionAnswer(
                  session,
                  {
                    correct: true,
                    verdict: hadMistake ? 'typo' : 'exact',
                    canonicalAnswer: '',
                  },
                  'пары сопоставлены',
                ),
              );
            }}
          />
        )}

        {ex && ex.kind === 'type_in' && (
          <TypeInView
            exercise={ex}
            value={typedVal}
            disabled={isChecked}
            script={script}
            onChange={setTypedVal}
            onSubmit={handleCheck}
          />
        )}

        {ex && ex.kind === 'fill_blank' && (
          <FillBlankView
            exercise={ex}
            selected={choiceVal}
            disabled={isChecked}
            script={script}
            onSelect={setChoiceVal}
          />
        )}
      </main>

      {!isChecked && ex && ex.kind !== 'match_pairs' && (
        <footer class="lesson-footer">
          <button type="button" class="btn btn-ghost" onClick={handleSkip}>
            ПРОПУСТИТЬ
          </button>
          <button
            type="button"
            class="btn btn-success lesson-check-btn"
            disabled={!canCheck}
            onClick={handleCheck}
          >
            ПРОВЕРИТЬ
          </button>
        </footer>
      )}

      {isChecked && session.lastResult && ex && (
        <FeedbackSheet
          result={session.lastResult}
          answerLang={answerLanguageOf(ex)}
          script={script}
          noteOrExplain={ex.explain ?? ex.note}
          onNext={handleNext}
          onReportMyAnswer={
            session.lastResult.correct
              ? undefined
              : async () => {
                  await addAnswerReport({
                    lessonId: mode.kind === 'lesson' ? mode.lessonId : 'review',
                    exerciseKind: ex.kind,
                    prompt: canonicalAnswerForSkip(ex),
                    userAnswer: session.lastUserAnswer,
                    expectedAnswer: session.lastResult?.canonicalAnswer ?? '',
                  });
                }
          }
        />
      )}

      {showExitModal && (
        <div class="modal-backdrop" role="dialog" aria-modal="true">
          <div class="modal-card">
            <h2>Выйти из урока?</h2>
            <p>Текущий прогресс урока не сохранится.</p>
            <div class="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" class="btn btn-ghost" onClick={() => setShowExitModal(false)}>
                Остаться
              </button>
              <button
                type="button"
                class="btn btn-danger"
                onClick={() => {
                  const partial = summarizeSession(session);
                  void recordPartialSessionSrs(partial.itemOutcomes);
                  setShowExitModal(false);
                  navigate('/');
                }}
              >
                Выйти
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
