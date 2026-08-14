# qBittorrent Manager

Chrome Manifest V3 расширение для добавления magnet/.torrent-ссылок и управления загрузками через qBittorrent Web API.

## Возможности

- добавление magnet и HTTP(S) `.torrent` ссылок из контекстного меню;
- категории `Movie`, `TV`, `Other` и автоматическое определение типа контента;
- теги `browser`, `auto` и `source-<domain>`;
- отдельные адреса API и Web UI;
- поддержка API-шлюза через заголовок `X-QBT-Client-Token`;
- хранение логина, пароля и токена в `chrome.storage.local`;
- современный адаптивный интерфейс без внешних artwork-зависимостей: локальные SVG-иконки, status chips, поиск и фильтры;
- просмотр торрентов, download/upload speeds, ETA, ratio, прогресса, категорий и тегов;
- отдельное pop-out окно менеджера с desktop layout: sidebar, список торрентов и details panel;
- автоматическое определение версии qBittorrent/Web API; для qBittorrent 5.x используются `stop/start`, для 4.x сохраняется fallback на `pause/resume`;
- optional host permissions: Chrome даёт расширению доступ только к настроенному API-хосту;
- unit-тесты чистой логики;
- GitHub Actions: CI, сборка ZIP и полностью автоматические GitHub Releases.

## Пример схемы подключения

Репозиторий не содержит личных доменов, IP-адресов или токенов. В настройках можно использовать собственные адреса, например:

- Web UI: `https://qbittorrent.example.com`
- API расширения: `https://qbt-api.example.com`
- либо локальный адрес вида `http://192.0.2.10:8080`

Если используется reverse proxy/API gateway, он может проверять `X-QBT-Client-Token` и проксировать запросы в qBittorrent.

Идентификатор Chrome-расширения на reverse proxy не требуется.

## Совместимость с qBittorrent

Основная целевая конфигурация проекта: **qBittorrent-nox 5.1.4**, включая Debian 13 backports package `5.1.4-1~bpo13+1`.

При проверке подключения расширение запрашивает:

- `/api/v2/app/version` — версию qBittorrent;
- `/api/v2/app/webapiVersion` — версию Web API.

Для qBittorrent 5.x действия остановки/продолжения сначала используют `/api/v2/torrents/stop` и `/api/v2/torrents/start`. Для старых серверов 4.x расширение предпочитает legacy `/pause` и `/resume`, сохраняя противоположный endpoint как fallback.

Состояния `stoppedDL`/`stoppedUP` и legacy `pausedDL`/`pausedUP` обрабатываются одинаково в UI, чтобы обновление сервера не ломало фильтры и кнопки управления.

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

## Установка готового GitHub Release

1. Открой GitHub → **Releases**.
2. Скачай `qbittorrent-manager-vX.Y.Z.zip` из Assets.
3. Распакуй ZIP в постоянную папку.
4. Открой `chrome://extensions`.
5. Включи **Режим разработчика**.
6. Нажми **Загрузить распакованное расширение** и выбери распакованную папку.

При первом сохранении адреса API Chrome запросит доступ только к указанному хосту.

> Обычный Chrome не устанавливает локальный ZIP напрямую как Web Store-пакет. ZIP из Release — это готовая сборка, которую нужно один раз распаковать и выбрать через «Загрузить распакованное расширение».

## Команды

| Команда | Назначение |
|---|---|
| `npm test` | unit-тесты через встроенный `node:test` |
| `npm run validate` | проверка manifest, версии и обязательных файлов |
| `npm run check` | validate + unit-тесты |
| `npm run build` | проверка + сборка release ZIP |
| `npm run release:patch` | bump patch, тесты, build, commit и tag |
| `npm run release:minor` | то же для minor |
| `npm run release:major` | то же для major |

## Автоматические релизы

Главный сценарий теперь полностью автоматический:

```text
изменения → push/merge в main → tests → patch version bump → build ZIP
→ release commit → tag vX.Y.Z → GitHub Release → ZIP в Assets
```

`.github/workflows/auto-release.yml` запускается при изменениях в `main` (кроме чисто README/CHANGELOG/docs-правок) и автоматически:

1. выполняет unit-тесты и валидацию;
2. увеличивает patch-версию от самой новой версии между `manifest.json` и существующими Git tags, поэтому уже занятый tag автоматически пропускается;
3. собирает ZIP;
4. создаёт release commit и Git tag;
5. отправляет их обратно в `main`;
6. создаёт GitHub Release;
7. прикладывает ZIP и SHA-256 checksum.

То есть после обычного merge/push кода в `main` вручную создавать tag или Release не нужно.

`.github/workflows/release.yml` остаётся резервным сценарием: если semver-tag `vX.Y.Z` создан вручную, он также проверит проект, пересоберёт ZIP и создаст GitHub Release.

CI для всех веток и pull request находится в `.github/workflows/ci.yml`; сборка сохраняется как временный Actions artifact даже до релиза.


### Индикация активности

Иконка расширения в панели Chrome меняет состояние без стандартного текстового badge: синий ореол показывает активную загрузку, зелёный — раздачу, красный — ошибку. При загрузке используются два кадра синего кольца для эффекта пульса. В Manifest V3 фоновый service worker может быть приостановлен Chrome, поэтому частота визуального пульса зависит от жизненного цикла service worker; само состояние иконки обновляется heartbeat-мониторингом.

## Безопасность

Секреты и личная инфраструктура не должны попадать в Git. Репозиторий использует только нейтральные example-адреса. API-токен и пароль сохраняются локально в `chrome.storage.local`.

Manifest не содержит постоянного доступа к конкретным серверам. Через `optional_host_permissions` расширение запрашивает доступ к тому HTTP(S)-хосту, который пользователь явно указал в настройках.

Не добавляй реальные токены, домены приватной инфраструктуры, приватные IP, `.pem`, `.env` или ключи в репозиторий.
