# Changelog

Все заметные изменения проекта фиксируются в этом файле.

## Unreleased

- Полностью переработан popup в современный тёмный интерфейс без внешних постеров и artwork-зависимостей.
- Добавлены локальные SVG-иконки категорий Movie / TV / Other, status chips, live search и быстрые фильтры.
- Отдельное окно получило адаптивный desktop layout: sidebar, список торрентов и панель подробностей выбранной загрузки.
- Dashboard теперь показывает суммарные download/upload speeds и общее количество торрентов.
- Добавлена client-side фильтрация по статусу, категории и поисковой строке с unit-тестами.
- Detached window по умолчанию открывается шире, чтобы сразу помещался desktop layout.
- Автоматический release теперь выбирает следующую свободную semver-версию с учётом уже существующих Git tags и не падает при stale manifest version.
- Добавлены unit-тесты для вычисления release-версии и коллизий тегов.
- Добавлено отдельное pop-out окно менеджера с повторным фокусом уже открытого окна.
- Добавлен integration test для создания, повторного использования и закрытия detached window.
- Удалены персональные домены и IP-адреса из репозитория и runtime defaults.
- Добавлены neutral example placeholders для API и Web UI.
- Host-доступ переведён на `optional_host_permissions` с запросом разрешения только для настроенного API origin.
- Добавлен полностью автоматический patch-release после push/merge в `main`.
- GitHub Release теперь получает готовый ZIP и SHA-256 checksum.
- Добавлены unit-тесты для host permission patterns.

## 3.1.0

- Защищённый API-домен qBittorrent с `X-QBT-Client-Token`.
- Отдельные адреса API и Web UI.
- Локальное хранение логина, пароля и API-токена.
- Автоопределение категорий Movie / TV / Other.
- Автоматические теги источника.
- Управление pause/resume из popup.
- Статистика загрузок и фильтры.
- Git/CI foundation, автоматическая сборка и unit-тесты.
