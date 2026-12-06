import { navigate } from '../../app/router';
import { courseIndex } from '../../content';
import { formatSerbian } from '../../lib/translit';
import { scriptSignal } from '../../state/store';
import { useSub } from '../../state/useSub';

export function GuideScreen({ unitId }: { unitId: string }) {
  const unit = courseIndex.unitsById.get(unitId);
  const script = useSub(scriptSignal);

  if (!unit) {
    return (
      <main class="container">
        <div class="card">
          <h2>Справка не найдена</h2>
          <button type="button" class="btn" onClick={() => navigate('/')}>
            Назад
          </button>
        </div>
      </main>
    );
  }

  return (
    <main class="container guide-screen">
      <div class="subpage-header">
        <button type="button" class="btn btn-ghost btn-small" onClick={() => navigate('/')}>
          ← К урокам
        </button>
        <span class="subpage-subtitle">{formatSerbian(unit.title.sr, script, unit.title.cyr)}</span>
      </div>

      <article class="card guide-article" dangerouslySetInnerHTML={{ __html: unit.guideHtml }} />
    </main>
  );
}
