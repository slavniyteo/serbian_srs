# Srpski

Персональный тренажёр сербского языка в механике Duolingo по материалу конкретного учебника — без рекламы, гемов, сердечек и серверной части.

Работает в двух режимах из одной сборки:

- **Telegram Mini App (основной режим):** открывается через кнопку меню бота в Telegram, прогресс мгновенно сохраняется в `localStorage` и фоном синхронизируется между телефоном и компьютером через **Telegram CloudStorage**.
- **Обычный браузер / PWA:** устанавливается на домашний экран, работает офлайн через Service Worker, поддерживает экспорт и импорт прогресса в JSON.

Подробная дизайн-документация и дорожная карта лежат в [`docs/`](docs/README.md).

## Быстрый старт локально

```bash
npm install
npm run dev        # сборка контента + локальный сервер Vite
npm run check      # строгая валидация контента + typecheck + lint + все тесты
npm run build      # продакшен-сборка с PWA в dist/
```

Полезные параметры URL:

- `#/debug` (или `?debug=1`, либо 7 нажатий на строку версии внизу вкладки «Профиль») — экран отладки: быстрый запуск любого урока, инспектор карточек FSRS и живая проверка Telegram CloudStorage.
- `#/lesson/u00.l01?seed=1` — детерминированный порядок упражнений урока.

## Деплой в Telegram без серверов (разовая настройка)

1. Создай публичный репозиторий на GitHub и запушь ветку `main`:
   ```bash
   git remote add origin https://github.com/<user>/<repo>.git
   git push -u origin main
   ```
2. В репозитории открой **Settings → Pages** и в разделе **Build and deployment** выбери **Source: GitHub Actions**. Workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) сам проверит контент, прогонит тесты и опубликует сайт на `https://<user>.github.io/<repo>/`.
3. В Telegram открой **@BotFather**:
   - `/newbot` → задай имя и `@username` бота;
   - **Bot Settings → Configure Mini App → Enable Mini App** → укажи `https://<user>.github.io/<repo>/`;
   - **Bot Settings → Menu Button → Configure menu button** → тот же URL и название кнопки «Учить».
4. Отправь жене ссылку на бота. Сервер или запущенный процесс бота не нужны.

## Как устроен контент

Весь учебный материал хранится в [`content/`](content/course.yaml) в виде YAML и Markdown:

- `content/course.yaml` — список юнитов курса;
- `content/units/<slug>/unit.yaml` — заголовок юнита, ссылка на главу учебника и список уроков;
- `content/units/<slug>/guide.md` — грамматическая шпаргалка юнита;
- `content/units/<slug>/lexicon.yaml` — глоссы словоформ для подсказок по нажатию на слова в задании;
- `content/units/<slug>/l01-*.yaml` — новые слова, предложения с допустимыми вариантами (`alt_sr`, `alt_ru`) и ручные грамматические упражнения (`fill_blank`, `choose`).

Команда `npm run content -- --strict` проверяет схемы, уникальность всех `id`, корректность упражнений и **100% покрытие лексики** (в предложениях урока не может встретиться словоформа, которой ещё не было в текущем или предыдущих уроках/лексиконах), указывая путь к файлу и номер строки при любой ошибке.
