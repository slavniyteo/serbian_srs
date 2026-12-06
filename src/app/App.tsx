import { useEffect } from 'preact/hooks';
import { initRouter, navigate, routeSignal } from './router';
import { initAppStore, storeReadySignal } from '../state/store';
import { useSub } from '../state/useSub';
import { DebugScreen } from '../ui/screens/DebugScreen';
import { GuideScreen } from '../ui/screens/GuideScreen';
import { LessonScreen } from '../ui/screens/LessonScreen';
import { PathScreen } from '../ui/screens/PathScreen';
import { ProfileScreen } from '../ui/screens/ProfileScreen';
import { ReviewScreen } from '../ui/screens/ReviewScreen';

export function App() {
  const route = useSub(routeSignal);
  const ready = useSub(storeReadySignal);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const search = new URLSearchParams(window.location.search);
      if (search.get('debug') === '1' && !window.location.hash) {
        navigate('/debug');
      }
    }
    initRouter();
    void initAppStore();
  }, []);

  if (!ready) {
    return (
      <main class="container" style={{ textAlign: 'center', paddingTop: '64px' }}>
        <p style={{ color: 'var(--text-muted)' }}>Загрузка…</p>
      </main>
    );
  }

  switch (route.name) {
    case 'lesson':
      return (
        <LessonScreen
          key={`${route.lessonId}-${route.seed ?? ''}`}
          mode={{ kind: 'lesson', lessonId: route.lessonId, seed: route.seed }}
        />
      );
    case 'review':
      return <ReviewScreen seed={route.seed} />;
    case 'guide':
      return <GuideScreen unitId={route.unitId} />;
    case 'profile':
      return <ProfileScreen />;
    case 'debug':
      return <DebugScreen />;
    case 'path':
      return <PathScreen />;
  }
}
