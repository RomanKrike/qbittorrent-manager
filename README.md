# qBittorrent Manager

Chrome Manifest V3 расширение для добавления magnet/.torrent-ссылок и управления загрузками через qBittorrent Web API.

## Возможности

- добавление magnet и HTTP(S) `.torrent` ссылок из контекстного меню;
- категории `Movie`, `TV`, `Other` и автоматическое определение типа контента;
- теги `browser`, `auto` и `source-<domain>`;
- отдельные адреса API и Web UI;
- поддержка API-шлюза через заголовок `X-QBT-Client-Token`;
- хранение логина, пароля и токена в `chrome.storage.local`;
- просмотр активных торрентов, скорости, ETA и прогресса;
- pause/resume с совместимостью со старыми и новыми endpoint qBittorrent;
- unit-тесты чистой логики;
- GitHub Actions: CI, сборка ZIP и автоматический GitHub Release по semver-тегу.

## Рекомендуемая схема подключения

- Web UI: `https://qbittorrent.blinpi.ru`
- API расширения: `https://qbt-api.blinpi.ru`
- Nginx Proxy Manager проверяет `X-QBT-Client-Token` и проксирует запросы в qBittorrent.

Идентификатор Chrome-расширения на reverse proxy не требуется.

## Структура

```text
.
├── .github/workflows/     # CI и автоматические releases
├── lib/                   # чистая тестируемая логика
├── scripts/               # validate/build/release automation
├── tests/                 # node:test unit tests
├── background.js          # MV3 service worker
├── popup.html
├── popup.css
├── popup.js
├── manifest.json
└── package.json
```

## Требования для разработки

- Node.js 22+
- npm
- Git
- Google Chrome / Chromium с Manifest V3

В runtime расширения npm-зависимости не используются.

## Первый запуск

```bash
npm ci
npm run check
npm run build
```

Готовый архив появится в `dist/qbittorrent-manager-v<version>.zip`.

Для локальной разработки можно открыть `chrome://extensions`, включить режим разработчика и загрузить корень репозитория через **Load unpacked / Загрузить распакованное расширение**.

## Команды

| Команда | Назначение |
|---|---|
| `npm test` | unit-тесты через встроенный `node:test` |
| `npm run validate` | проверка manifest, версии и обязательных файлов |
| `npm run check` | validate + unit-тесты |
| `npm run build` | проверка + сборка installable ZIP |
| `npm run release:patch` | bump patch, тесты, build, commit и tag |
| `npm run release:minor` | то же для minor |
| `npm run release:major` | то же для major |

## Git workflow

Обычная разработка:

```bash
git checkout -b feature/beautiful-popup
# изменения
git add .
git commit -m "feat: redesign popup"
git push -u origin feature/beautiful-popup
```

GitHub Actions на push/PR автоматически запускает валидацию, тесты и сборку. ZIP сохраняется как workflow artifact.

## Выпуск новой версии

Перед релизом рабочее дерево должно быть чистым.

```bash
npm run release:patch
```

Скрипт:

1. увеличит версию одновременно в `manifest.json` и `package.json`;
2. выполнит `npm run check`;
3. соберёт ZIP;
4. создаст release commit;
5. создаст Git tag `vX.Y.Z`.

После этого:

```bash
git push origin main --follow-tags
```

Или одной командой:

```bash
npm run release:patch -- --push
```

Push тега `vX.Y.Z` запускает `.github/workflows/release.yml`: версия проверяется, тесты выполняются заново, ZIP пересобирается, а GitHub Release создаётся автоматически с generated release notes и архивом расширения.

## Безопасность

Секреты не должны попадать в Git. API-токен и пароль сохраняются только в `chrome.storage.local`. Не добавляй реальные токены, `.pem`, `.env` или приватные ключи в репозиторий.
