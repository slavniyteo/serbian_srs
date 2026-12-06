# 02. Архитектура

## Стек

| Слой | Выбор | Почему |
|---|---|---|
| Язык | TypeScript (strict) | Типы для контента и состояния, меньше ошибок |
| UI | **Preact** + `@preact/signals` | API как у React, около 4 КБ, сигналы удобны для глобального состояния |
| Сборка | Vite | Быстрая разработка, простая статическая сборка |
| Стили | CSS Modules + CSS-переменные | Без рантайма; темы через переменные (светлая, тёмная, из Telegram) |
| SRS | `ts-fsrs` | Проверенная реализация FSRS |
| Сжатие | `lz-string` | Сжатие состояния для CloudStorage |
| Контент (build-time) | `yaml` + `zod` | Парсинг и строгая валидация YAML; в бандл приложения не попадают |
| PWA | `vite-plugin-pwa` | Manifest и service worker для офлайна и установки |
| Тесты | Vitest, `@testing-library/preact`, `fast-check`, Playwright | Unit, property-based, e2e |
| CI/CD | GitHub Actions → GitHub Pages | Бесплатно, деплой при пуше в `main` |

Целевой размер JS: не больше 150 КБ gzip без контента.

## Модули

```mermaid
flowchart TD
    subgraph build["Build time"]
        Y["content/*.yaml"] --> V["scripts/build-content.ts<br/>parse + validate + coverage"]
        V --> J["src/generated/course.json"]
    end

    subgraph app["Приложение (браузер)"]
        UI["ui/ (экраны, упражнения)"] --> ST["state/ (signals, progress store)"]
        UI --> EN["engine/ (генерация, проверка, сессия, SRS)"]
        EN --> CT["content/ (типы, загрузка курса)"]
        CT --> J
        EN --> LIB["lib/ (translit, normalize, rng)"]
        ST --> SY["state/sync (merge, codec, sync manager)"]
        SY --> PL["platform/ (telegram, kv adapters)"]
    end

    PL --> LS[("localStorage")]
    PL --> TC[("Telegram CloudStorage")]
```

Правило зависимостей: `engine/` и `lib/` — чистый TypeScript без DOM и Preact, полностью покрываются unit-тестами. `platform/` — единственное место, где есть обращения к `window.Telegram`.

## Структура репозитория

```
content/
  course.yaml                 # порядок юнитов, метаданные курса
  units/
    00-start-upoznavanje/
      unit.yaml               # id, название, список уроков, ссылка на учебник
      guide.md                # грамматическая справка юнита
      lexicon.yaml            # словоформы → глоссы (для подсказок по тапу)
      l01-pozdravi.yaml       # урок: слова, предложения, ручные упражнения
      ...
scripts/
  build-content.ts            # YAML → JSON + валидация
  content-report.ts           # отчёт: покрытие лексики, статистика юнитов
src/
  main.tsx, app/              # оболочка, роутер, провайдеры
  platform/                   # telegram.ts, kv/{local,telegram,memory}.ts, haptics
  content/                    # типы курса, загрузчик, индекс по id
  engine/                     # generator, checker, session, srs, xp, streak, unlock
  state/                      # progress model, merge, codec, sync, settings
  lib/                        # translit, normalize, levenshtein, rng, dates
  ui/
    components/               # Button, ProgressBar, FeedbackSheet, Tile, ...
    exercises/                # Choose, WordBank, MatchPairs, TypeIn, FillBlank
    screens/                  # Path, Lesson, Results, Review, Stats, Settings, Guide, Debug
  generated/course.json       # артефакт сборки (в .gitignore)
tests/e2e/                    # Playwright
docs/
.github/workflows/deploy.yml
```

## Роутинг

Свой маленький hash-роутер (`#/`, `#/lesson/u01.l02`, `#/review`, `#/stats`, `#/settings`, `#/guide/u01`, `#/debug`). Hash выбран, потому что на GitHub Pages нет SPA-fallback. Роутер интегрирован с Telegram `BackButton`: на некорневых экранах показывается нативная кнопка «назад».

## Платформенный слой (Telegram)

`platform/telegram.ts`:
- Скрипт `telegram-web-app.js` подключается в `index.html`. Режим Telegram определяется по `Telegram.WebApp.initData !== ''`.
- При старте: `ready()`, `expand()`, `disableVerticalSwipes()` (чтобы свайп вниз во время урока не закрывал приложение; при `isVersionAtLeast('7.7')`), подписка на `themeChanged`.
- Во время урока: `enableClosingConfirmation()`, при выходе из урока — `disable`.
- `HapticFeedback.notificationOccurred('success' | 'error')` на проверке ответа.
- Цвета темы (`themeParams`) мапятся на CSS-переменные фона и текста. Акцентные цвета (зелёный/красный) остаются нашими.
- Поделиться жалобами: `openTelegramLink('https://t.me/share/url?text=...')`.
- `initData` не валидируем: бэкенда нет, данные принадлежат одному пользователю.

## Хранение и синхронизация

### Модель прогресса

```ts
type ISODate = string;      // 'YYYY-MM-DD' в локальной таймзоне
type Ms = number;           // unix ms

interface Progress {
  schema: 1;
  lessons: Record<LessonId, {
    completions: number;     // сколько раз пройден (влияет на сложность при повторе)
    bestAccuracy: number;    // 0..1
    lastAt: Ms;
  }>;
  cards: Record<ItemId, SrsCard & { updatedAt: Ms }>; // состояние FSRS по слову/предложению
  xp: Record<ISODate, Record<DeviceId, number>>;      // XP за день по устройствам
  settings: Settings & { updatedAt: Ms };
  reports: Record<ReportId, AnswerReport>;            // «мой ответ верный», ещё не отправленные
}
```

`DeviceId` — случайный id, сгенерированный один раз и хранящийся только локально (в синхронизируемые данные не входит).

Производные величины (стрик, общий XP, число выученных слов) **не хранятся**, а вычисляются из `xp`, `lessons` и `cards`. Поэтому нечему рассинхронизироваться.

### Слияние (merge)

`merge(a, b)` — коммутативная, ассоциативная и идемпотентная операция (покрыта property-тестами на `fast-check`):

| Поле | Правило |
|---|---|
| `lessons[id]` | `completions = max`, `bestAccuracy = max`, `lastAt = max` |
| `cards[id]` | побеждает запись с большим `updatedAt` (при равенстве — детерминированный tie-break по сериализации) |
| `xp[date][device]` | `max`. Каждое устройство пишет только свой счётчик, поэтому сумма по устройствам корректна |
| `settings` | побеждает больший `updatedAt` |
| `reports` | объединение; отправленные удаляются tombstone-флагом `sent: true` |

### KV-адаптеры

```ts
interface KV {
  get(keys: string[]): Promise<Record<string, string | undefined>>;
  set(key: string, value: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
  keys(): Promise<string[]>;
}
```

Реализации: `LocalKV` (localStorage), `TelegramCloudKV` (обёртка над callback-API `CloudStorage`, требует Bot API ≥ 6.9), `MemoryKV` (тесты; умеет имитировать ошибки и задержки).

### Синхронизация с Telegram CloudStorage

Ограничения CloudStorage: до 1024 ключей, ключ 1–128 символов `[A-Za-z0-9_-]`, значение до 4096 символов.

**Кодек:** `JSON.stringify` → `lz-string.compressToBase64` → чанки по 4000 символов.

**Раскладка ключей:**
- `p_meta` → `{"v":1,"schema":1,"gen":"<base36 ts>","n":<chunks>,"sum":"<crc32>"}`
- `p_<gen>_<i>` → i-й чанк поколения `gen`

**Запись (push):** записать все чанки нового поколения → записать `p_meta` → удалить чанки поколения, которое было в `p_meta` до нашей записи. Если запись прервётся на середине, `p_meta` по-прежнему указывает на целое старое поколение. Мусор (поколения старше текущего больше чем на час) чистится при следующей синхронизации.

**Чтение (pull):** `p_meta` → чанки → проверка `sum`. Если чанка нет (параллельная запись), повторить один раз, иначе пропустить синхронизацию в этот раз.

**Цикл синхронизации:**
1. Старт: состояние читается из `localStorage`, UI рисуется сразу.
2. Фоном: pull → `merged = merge(local, cloud)` → если `merged ≠ local`, обновить UI и localStorage; если `merged ≠ cloud`, push.
3. Каждое изменение сразу пишется в `localStorage`, push в облако — с debounce 3 с, плюс принудительно в конце урока и на `visibilitychange → hidden`.
4. Если `cloud.schema > app.schema` (открыта старая закэшированная версия), не пушить и показать «Доступно обновление, перезапустите приложение».

Оценка объёма: 3000 карточек × ~80 символов ≈ 240 КБ JSON → около 60 КБ после сжатия → примерно 15 чанков. Лимит CloudStorage (~4 МБ) не достигается.

Индикатор в шапке: ☁️ синхронизировано / ⟳ идёт / ⚠ ошибка (по тапу видно время последней удачной синхронизации).

### Экспорт и импорт
- Экспорт: JSON прогресса копируется в буфер обмена; в браузерном режиме ещё и скачивается файлом.
- Импорт: вставить JSON → `merge(current, imported)`. Импорт сливает данные, а не заменяет, поэтому ничего не теряется.

### Миграции
`schema` растёт при несовместимых изменениях модели; в `state/migrations.ts` лежат функции `vN → vN+1`, они применяются при чтении и local, и cloud.

**Стабильность id контента критична:** карточки SRS привязаны к `ItemId`. Переименование id делается только через `content/renames.yaml` (старый → новый), а миграция переносит карточки. Карточки удалённых элементов игнорируются и не мешают.

## Сборка контента

`npm run content` (вызывается в `predev` и `prebuild`):
1. Читает `content/**/*.yaml`, валидирует по zod-схемам.
2. Проверяет уникальность id, ссылки, корректность упражнений (ответ есть среди вариантов, у `fill_blank` ровно один пропуск и т. д.).
3. **Проверка покрытия лексики:** каждая словоформа в предложениях урока должна быть в лексиконе текущего или предыдущих юнитов. Если нет — предупреждение (`--strict` в CI превращает его в ошибку).
4. Пишет `src/generated/course.json` и краткий отчёт.

## Деплой

`.github/workflows/deploy.yml`: push в `main` → `npm ci` → `npm run content -- --strict` → `npm test` → `npm run build` (`base: '/<repo>/'`) → `actions/upload-pages-artifact` → `actions/deploy-pages`.

Обновления до неё доходят сами: при следующем открытии Mini App подтягивается новый `index.html`. Service worker в режиме `autoUpdate`.

## Тестирование

| Уровень | Что | Инструмент |
|---|---|---|
| Unit | translit, normalize, checker, generator (seeded RNG), session state machine, srs-маппинг, streak/xp, unlock | Vitest |
| Property | `merge` (коммутативность, ассоциативность, идемпотентность), кодек (`decode(encode(x)) = x`), sync при сбоях KV | fast-check |
| Контент | валидатор и покрытие лексики на каждом коммите | `npm run content -- --strict` |
| Компоненты | упражнения: ввод → состояние ответа | @testing-library/preact |
| E2E | вьюпорт Pixel 7: пройти урок 1 (`?seed=1`), перезагрузить, проверить прогресс; режим с мок-объектом `window.Telegram` и MemoryKV | Playwright |
| Ручное | на её телефоне в Telegram | чек-лист в roadmap |

Debug-экран `#/debug` (доступен по 7 тапам на версию в настройках или по `?debug=1`): открыть любой урок, прогнать все упражнения урока подряд, посмотреть состояние SRS, сбросить прогресс, проверить CloudStorage.
