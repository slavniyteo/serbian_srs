import { navigate, routeSignal } from '../../app/router';
import { dueCountSignal } from '../../state/store';
import { useSub } from '../../state/useSub';

export function BottomNav() {
  const route = useSub(routeSignal);
  const dueCount = useSub(dueCountSignal);

  return (
    <nav class="bottom-nav" aria-label="Основная навигация">
      <button
        type="button"
        class={`nav-tab ${route.name === 'path' ? 'nav-tab-active' : ''}`}
        onClick={() => navigate('/')}
      >
        <span class="nav-icon" aria-hidden="true">
          🛤️
        </span>
        <span class="nav-label">Путь</span>
      </button>

      <button
        type="button"
        class={`nav-tab ${route.name === 'review' ? 'nav-tab-active' : ''}`}
        onClick={() => navigate('/review')}
      >
        <span class="nav-icon-wrap">
          <span class="nav-icon" aria-hidden="true">
            🔁
          </span>
          {dueCount > 0 && <span class="nav-badge">{dueCount > 99 ? '99+' : dueCount}</span>}
        </span>
        <span class="nav-label">Повторение</span>
      </button>

      <button
        type="button"
        class={`nav-tab ${route.name === 'profile' ? 'nav-tab-active' : ''}`}
        onClick={() => navigate('/profile')}
      >
        <span class="nav-icon" aria-hidden="true">
          👤
        </span>
        <span class="nav-label">Профиль</span>
      </button>
    </nav>
  );
}
