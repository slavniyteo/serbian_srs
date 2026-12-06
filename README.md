# Srpski

Персональный тренажёр сербского языка в механике Duolingo по материалу конкретного учебника — без рекламы, гемов, сердечек и серверной части.

Работает как **Telegram Mini App** (прогресс синхронизируется через Telegram CloudStorage) и как обычное веб-приложение / PWA в браузере (`localStorage` + экспорт/импорт).

Подробная документация лежит в [`docs/`](docs/README.md).

## Разработка

```bash
npm install
npm run dev        # сборка контента + локальный сервер Vite
npm run check      # строгая проверка контента + typecheck + lint + тесты
npm run build      # продакшен-сборка в dist/
```

## Сборка контента

Контент хранится в `content/` в виде YAML и Markdown:

```bash
npm run content            # компиляция в src/generated/course.json с предупреждениями
npm run content -- --strict # предупреждения считаются ошибками (режим CI)
```

## Деплой (разовая настройка)

1. Создай публичный репозиторий на GitHub и запушь ветку `main`.
2. В **Settings → Pages** выбери **Source: GitHub Actions**.
3. В **@BotFather**:
   - `/newbot` → задай имя и username бота;
   - **Bot Settings → Configure Mini App → Enable** → укажи `https://<user>.github.io/<repo>/`;
   - **Bot Settings → Menu Button** → тот же URL и название кнопки «Учить».
