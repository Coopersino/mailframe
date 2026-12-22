# Mailframe

Просмотр настоящих снимков Gmail на Samsung Galaxy A52 и iPhone 12 рядом. Интерфейс размещён на GitHub Pages. Samsung проверен через ADB, включая длинное письмо. Адаптер iPhone подготовлен отдельно; доверенное USB-подключение подтверждено 22 декабря; для снимка ещё требуется подготовить developer-службу.

Репозиторий: https://github.com/Coopersino/mailframe

Опубликованный интерфейс GitHub Pages: https://coopersino.github.io/mailframe/

## Текущий MVP

- Gmail на двух платформах. Samsung Galaxy A52, Android 14 / One UI 6.1 подтверждены по ADB, полный снимок 1080×11096 проверен. iPhone 12 по USB подтвердил iOS 27.2.1 и Gmail 6.0.261207; снимок пока ожидается.
- Письмо на телефоне открывается вручную. Интерфейс показывает снимок, устройство, систему, версию Gmail и время.
- Обновление опубликованного результата, увеличение и скачивание PNG.
- Открытие собственного PNG только в текущем браузере без загрузки на сервер.
- Интерфейс опубликован из ветки codex/pages. Публичный сайт пока без снимка; подготовленный workflow домашнего захвата требует дальнейшей настройки.

Снимки и личные идентификаторы не добавляются в историю Git. GitHub Pages показывает опубликованные файлы посетителям сайта: для публикации используйте только тестовые письма без личных данных. Отдельного входа владельца и API в текущей версии нет.

## Запуск

Нужен Node.js 22 или новее. Сторонних npm-зависимостей нет. Настройка iPhone, Wi-Fi и Python-зависимостей — [docs/IPHONE.md](docs/IPHONE.md).

Для полного снимка дополнительно требуются Python 3 и Pillow: установка описана в [docs/MVP.md](docs/MVP.md). Для обычного снимка экрана используйте npm run capture -- --viewport.

    npm run dev

Открыть http://127.0.0.1:4173/mailframe/.

    npm run check
    npm run build
    npm run devices
    npm run capture

После успешного захвата:

    npm run build -- --capture artifacts/latest.json
    npm run dev -- --dir dist

Для обоих телефонов: npm run build -- --capture artifacts/latest.json --capture artifacts/iphone.json. Передавайте только существующие результаты.

Для второго dev-сервера выберите другой порт: --port 4174. Полная инструкция по ADB, Wi-Fi и GitHub runner: [docs/MVP.md](docs/MVP.md).

## Продолжить разработку

1. Прочитать [AGENTS.md](AGENTS.md), [HANDOFF.md](HANDOFF.md) и [TASKS.md](TASKS.md).
2. Samsung подключён, полный захват T67–T69 выполнен. Интерфейс опубликован (T65), следующий этап — удалённый просмотр реального снимка T66; остальные клиенты остаются в плане развития.
3. После проверенного выполнения обновить статус и подтверждение в TASKS.md, [журнал](docs/WORKLOG.md) и HANDOFF.md.

Для другого ИИ достаточно открыть всю папку проекта и написать: «Прочитай README.md, AGENTS.md и HANDOFF.md, продолжи по TASKS.md». История чата, LifeOS, Codex и облачная страница плана не требуются.

## Файлы

- [site/index.html](site/index.html), [site/style.css](site/style.css), [site/app.mjs](site/app.mjs) — статический интерфейс.
- [scripts/capture.mjs](scripts/capture.mjs) — локальный захват Gmail; [scripts/build.mjs](scripts/build.mjs) — сборка.
- [schemas/capture.schema.json](schemas/capture.schema.json), [schemas/job.schema.json](schemas/job.schema.json) — форматы данных; очередь ещё не реализована.
- [docs/MVP.md](docs/MVP.md) — настройка и публикация.
- [docs/DEVICES.md](docs/DEVICES.md) — телефоны и состояние их проверки.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DECISIONS.md](docs/DECISIONS.md) — архитектура и принятые решения.
- [TASKS.md](TASKS.md) — единственный источник текущих статусов; [HANDOFF.md](HANDOFF.md) — передача контекста.

## Локальные данные

.tools/ содержит локальную копию Platform Tools, .local/ — настройки и блокировку захвата, artifacts/ — снимки и метаданные, dist/ — результат сборки. Эти каталоги исключены из Git. При переносе на другой компьютер ADB, доверие устройства и домашний runner настраиваются заново.

Полный план включает Gmail, Mail.ru, Яндекс Почту и Рамблер на Android, iOS и в десктопных веб-версиях. iPhone 12 с iOS 27.2.1 подтверждён по USB; совместимость службы снимков проверяется в текущем этапе. Облачная страница плана является справочной копией; фактический прогресс хранится здесь.
