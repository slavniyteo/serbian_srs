import { useEffect, useState } from 'preact/hooks';
import { getTelegram, haptic, hasCloudStorage, isTelegram } from '../platform/telegram';
import { LocalKV } from '../platform/kv/local';
import { TelegramCloudKV } from '../platform/kv/telegram-cloud';

const SMOKE_KEY = 'smoke_probe';

interface ProbeState {
  status: 'idle' | 'running' | 'ok' | 'error';
  persistedFromBefore?: string;
  roundtripValue?: string;
  error?: string;
}

export function SmokePage() {
  const tg = getTelegram();
  const inTg = isTelegram();
  const cloudAvailable = hasCloudStorage();

  const [localBoots, setLocalBoots] = useState<number | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [cloud, setCloud] = useState<ProbeState>({ status: 'idle' });

  useEffect(() => {
    void (async () => {
      try {
        const kv = new LocalKV();
        const prev = await kv.get(['smoke_boots']);
        const next = Number(prev.smoke_boots ?? '0') + 1;
        await kv.set('smoke_boots', String(next));
        setLocalBoots(next);
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : String(err));
      }
    })();

    if (tg && cloudAvailable) {
      void (async () => {
        try {
          const kv = new TelegramCloudKV(tg.CloudStorage);
          const prev = await kv.get([SMOKE_KEY]);
          setCloud({ status: 'idle', persistedFromBefore: prev[SMOKE_KEY] });
        } catch (err) {
          setCloud({
            status: 'error',
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })();
    }
  }, [tg, cloudAvailable]);

  const runCloudRoundtrip = async () => {
    if (!tg || !cloudAvailable) return;
    setCloud((prev) => ({ ...prev, status: 'running', error: undefined }));
    try {
      const kv = new TelegramCloudKV(tg.CloudStorage);
      const stamp = new Date().toISOString();
      await kv.set(SMOKE_KEY, stamp);
      const readBack = await kv.get([SMOKE_KEY]);
      if (readBack[SMOKE_KEY] !== stamp) {
        throw new Error(`Несовпадение при чтении: ${String(readBack[SMOKE_KEY])}`);
      }
      haptic('success');
      setCloud((prev) => ({
        ...prev,
        status: 'ok',
        roundtripValue: stamp,
      }));
    } catch (err) {
      haptic('error');
      setCloud((prev) => ({
        ...prev,
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      }));
    }
  };

  return (
    <main class="container">
      <h1 style={{ margin: '0 0 4px', fontSize: '24px' }}>🇷🇸 Srpski — проверка среды</h1>
      <p style={{ margin: '0 0 16px', color: 'var(--text-muted)', fontSize: '14px' }}>
        Диагностическая страница этапа M0: проверяем Telegram Mini App, тему, localStorage и
        CloudStorage.
      </p>

      <section class="card">
        <h2>Среда запуска</h2>
        <dl class="kv-list">
          <dt>Режим</dt>
          <dd>
            {inTg ? (
              <span class="badge-ok">Telegram Mini App ✓</span>
            ) : (
              <span>Браузер (вне Telegram)</span>
            )}
          </dd>
          <dt>Платформа</dt>
          <dd>{tg ? tg.platform : navigator.platform || 'web'}</dd>
          <dt>Bot API</dt>
          <dd>{tg ? tg.version : '—'}</dd>
          <dt>Тема</dt>
          <dd>{tg ? tg.colorScheme : 'системная'}</dd>
          <dt>CloudStorage</dt>
          <dd>
            {cloudAvailable ? (
              <span class="badge-ok">доступен ✓</span>
            ) : (
              <span class="badge-warn">недоступен (нужен Telegram ≥ 6.9)</span>
            )}
          </dd>
        </dl>
      </section>

      <section class="card">
        <h2>Локальное хранилище (localStorage)</h2>
        {localError ? (
          <p class="badge-warn">Ошибка: {localError}</p>
        ) : (
          <dl class="kv-list">
            <dt>Статус</dt>
            <dd>
              <span class="badge-ok">работает ✓</span>
            </dd>
            <dt>Открытий страницы</dt>
            <dd>{localBoots ?? '…'} (увеличивается при перезапуске)</dd>
          </dl>
        )}
      </section>

      <section class="card">
        <h2>Telegram CloudStorage</h2>
        <dl class="kv-list">
          <dt>Сохранено ранее</dt>
          <dd>{cloud.persistedFromBefore ?? 'нет записи'}</dd>
          <dt>Последний тест</dt>
          <dd>
            {cloud.status === 'idle' && 'не запускался'}
            {cloud.status === 'running' && 'выполняется…'}
            {cloud.status === 'ok' && <span class="badge-ok">ОК ({cloud.roundtripValue}) ✓</span>}
            {cloud.status === 'error' && <span class="badge-warn">Ошибка: {cloud.error}</span>}
          </dd>
        </dl>
        <div class="btn-row">
          <button
            type="button"
            class="btn"
            disabled={!cloudAvailable || cloud.status === 'running'}
            onClick={() => void runCloudRoundtrip()}
          >
            Записать и прочитать CloudStorage
          </button>
          {inTg && (
            <button type="button" class="btn" onClick={() => haptic('success')}>
              Проверить вибрацию
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
