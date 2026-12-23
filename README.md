# Музыкальный Сад

Десктопный клиент Яндекс Музыки для Windows 10/11 с приятным интерфейсом «Сад за стеклом». Версия 0.2.0. Автор — NRLRM.

## Что это и что умеет

«Музыкальный Сад» — личный неофициальный плеер для Яндекс Музыки. Вход выполняется через аккаунт Яндекса, после чего открывается спокойный «сад за стеклом»: одна большая обложка, стеклянная панель текущего трека и парящая капсула навигации по разделам.

- **Музыка:** воспроизведение, перемотка, громкость, пауза, следующий и предыдущий треки, очередь, перемешивание и повтор (очередь или один трек). Качество выбирается в настройках, включая lossless.
- **Поиск:** треки, альбомы и исполнители, подсказки и пустое состояние; открывается сочетанием `Ctrl+K`, закрывается по `Escape`.
- **Коллекция «Мой сад»:** вкладки «Мне нравится», «Плейлисты» и «История». Любимые треки можно слушать и оценивать прямо в списке. Плейлисты открываются в том же листе и запускают свои треки в очередь; их можно создавать, переименовывать, удалять, добавлять и убирать треки.
- **Оценки:** лайк и дизлайк есть на экране «Сейчас», в поиске, коллекции и очереди. Изменение сразу отражается в интерфейсе, а при ошибке откатывается.
- **«Моя волна»:** персональная волна с настройками разнообразия и языка, кнопкой «Ещё треки» и обратной связью по трекам.
- **Тексты песен:** синхронный текст с подсветкой активной строки, переходом по нажатию на строку и отдельным сообщением, если текста нет.
- **История прослушивания:** хранится локально, группируется по дням, показывает, что и когда слушали.
- **Визуализатор «Жидкое стекло»:** на месте обложки — стеклянная капля с подвижным контуром и замкнутым спектральным кольцом, реагирующая на бас, громкость и высокие частоты.
- **Эквалайзер:** шесть полос (60 Гц, 250 Гц, 1 кГц, 4 кГц, 8 кГц, 12 кГц) и пресеты «Ровно», «Тёплый», «Бас», «Голос», «Яркий».
- **Оформление:** четыре акцента (персиковый, шалфей, туманный василёк, сухая роза), спокойный однотонный фон, плавные анимации и уважение к `prefers-reduced-motion`.
- **Удобства:** работа в системном трее, компактный мини-плеер, восстановление очереди, позиции и сессии волны после перезапуска, запоминание настроек.
- **Связка с MultiTool:** локальный HTTP-API, через который другой инструмент может читать состояние плеера, управлять им, искать треки, смотреть коллекцию и редактировать плейлисты.

## Минусы, костыли и ограничения

- **Неофициальное API Яндекс Музыки.** Приложение не связано с Яндексом. Вход идёт по OAuth Device Flow с публичными кредами официального Android-приложения. API может измениться или ограничить аккаунт в любой момент, а использование несёт риски по условиям сервиса. Приложение предназначено для личного использования.
- **Тексты песен держатся на недокументированной подписи.** Запрос подписывается HMAC-ключом Android-приложения и отправляется с Android-заголовком клиента. После обновлений официального приложения ключ может перестать работать; у части треков текста нет.
- **Lossless — обходной путь.** Сначала запрашивается `GET /get-file-info` с HMAC-подписью и заголовком десктопного клиента, а при ошибке или отсутствии файла происходит откат на `/download-info`. Ссылка на поток живёт около минуты, поэтому при долгой паузе трек нужно запустить заново.
- **Звук и CDN.** Поток загружается в `<audio>` с `crossOrigin="anonymous"` и подключён к Web Audio (эквалайзер и визуализатор). Если CDN изменит CORS-политику, Web Audio может перестать получать данные.
- **История Яндекса не обновляется.** `POST /play-audio` отправляется без гарантии доставки и возвращает `"ok"`, но серверная история не меняется. Поэтому история прослушивания ведётся локально в `history-<uid>.json`, а `POST /play-audio` остаётся вспомогательным.
- **Коллекция грузится целиком.** Лайкнутые треки загружаются пакетами по 50 (до 15000) в четыре параллельных запроса — на большой коллекции это занимает время. В интерфейсе список показывается порциями по 100 треков с кнопкой «Показать ещё».
- **Локальный HTTP-API — это локальный костыль для интеграции.** Он работает только на `127.0.0.1` без TLS, требует токен из файла, а при занятом порте приложение просто продолжает работать без API. Токен не шифруется — это обычный локальный файл `api-token.txt`.
- **Сборки без подписи.** Сертификата кода нет, поэтому Windows SmartScreen покажет предупреждение «неизвестный издатель».
- **Локальные данные не шифруются целиком.** В `userData` шифруется только OAuth-токен (`auth.bin` через `safeStorage`/DPAPI); настройки, история, состояние плеера и токен локального API хранятся обычными JSON/текстовыми файлами.

## Техническая часть

### Стек и архитектура

- Electron 45, electron-vite 6, React 19, TypeScript, electron-builder 26 (NSIS и portable), Vitest 5. `sharp` используется только как dev-зависимость для обработки изображений.
- Три процесса: `src/main`, `src/preload`, `src/renderer`.
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Renderer не получает Node, `fs`, сеть и токен.
- Всё системное идёт через типизированный мост `window.musicGarden` (`MusicGardenApi` в `src/shared/contract.ts`): реализация в `src/preload/index.ts`, IPC-обработчики в `src/main/index.ts`.
- Сетевые запросы API выполняются только в main через `net.fetch` Electron (системный прокси Chromium). `audio` также грузится сетевым стеком Chromium.
- Идентификатор приложения: `appId: ru.muzykalnysad.app`, имя продукта «Музыкальный Сад».

### Данные и пути

Данные лежат в `%APPDATA%\MuzykalnySad`, а у портативной сборки — в `MuzykalnySadData` рядом с exe (`PORTABLE_EXECUTABLE_DIR`).

| Файл | Назначение |
|---|---|
| `settings.json` | настройки приложения |
| `auth.bin` | токен входа, зашифрован через `safeStorage` (DPAPI) |
| `history-<uid>.json` | локальная история прослушивания |
| `playback-<uid>.json` | очередь, позиция, режимы повтора/перемешивания, сессия волны |
| `api-token.txt` | токен локального HTTP-API для MultiTool |

- Токен входа находится в памяти main-процесса и в зашифрованном `auth.bin`; в renderer, `localStorage` и `settings.json` он не попадает.
- История: до 5000 записей и 180 дней, дедупликация по треку внутри дня, группировка по локальной дате, от новых к старым.
- Состояние плеера: очередь до 2000 треков, `currentIndex`, `currentTime`, `shuffle`, `repeat`, `waveSession`, `waveTracks`. Сохраняется при изменениях, раз в 5 секунд и перед выгрузкой; после входа восстанавливается, а воспроизведение продолжается с сохранённой позиции.
- Лайкнутые треки: до 15000 записей, загрузка чанками по 50, `FETCH_CONCURRENCY = 4`.

### Настройки `settings.json`

| Поле | Значения | По умолчанию |
|---|---|---|
| `volume` | `0..1` | `0.8` |
| `quality` | `low`, `normal`, `high`, `lossless` | `high` |
| `accent` | `peach`, `sage`, `blue`, `rose` | `peach` |
| `calmBackground` | `boolean` | `false` |
| `waveDiversity` | `default`, `discover`, `favorite`, `popular` | `default` |
| `waveLanguage` | `any`, `russian`, `not-russian` | `any` |
| `visualizer` | `boolean` | `true` |
| `equalizerEnabled` | `boolean` | `false` |
| `equalizerBands` | 6 чисел, ±12 дБ | `[0, 0, 0, 0, 0, 0]` |

Неизвестные значения при чтении и записи игнорируются.

### Слой Яндекс Музыки

Базовый адрес: `https://api.music.yandex.net`, заголовок клиента `X-Yandex-Music-Client: YandexMusicDesktopAppWindows/5.13.2`.

- **Вход:** OAuth Device Flow (`https://oauth.yandex.ru/device/code` и `/token`), `device_id: music-garden-desktop-client`, `device_name: Музыкальный Сад`, публичный `client_id` официального Android-приложения. Приложение открывает `ya.ru/device`, показывает код и опрашивает токен.
- **Аккаунт:** `GET /account/status` — проверка аккаунта и наличия Плюса.
- **Поиск:** `GET /search?type=all`.
- **Воспроизведение:** `GET /tracks/{id}/download-info` → выбор потока → XML по `downloadInfoUrl` → MD5-подпись → `get-mp3`. Для lossless — `GET /get-file-info` с HMAC-подписью, заголовком `YandexMusicDesktopAppWindows/5.95.0` и параметрами `ts/trackId/quality=lossless/codecs/transports=raw/sign`, с откатом на `/download-info`.
- **Коллекция:** `GET /users/{uid}/likes/tracks`, `GET /users/{uid}/dislikes/tracks`, `GET /users/{uid}/playlists/list`, `GET /users/{uid}/playlists/{kind}`. Полные треки — `POST /tracks` с form-urlencoded `track-ids`.
- **Оценки:** `POST /users/{uid}/likes|dislikes/tracks/add-multiple` и `/remove`, `track-ids` в формате `trackId:albumId`.
- **Плейлисты:** создание `POST /playlists/create` (`title`, `visibility=private`), переименование `POST /playlists/{kind}/name`, удаление `POST /playlists/{kind}/delete`, изменение состава `POST /users/{uid}/playlists/{kind}/change-relative` (`revision`, `diff`).
- **«Моя волна»:** `POST /rotor/session/new` → `POST /rotor/session/{id}/tracks` → `POST /rotor/session/{id}/feedback` (события `radioStarted`, `trackStarted`, `trackFinished`, `skip`, `like`, `unlike`, `dislike`, `undislike`). Сиды настроек: `settingDiversity:*`, `settingLanguage:*`.
- **Тексты:** `GET /tracks/{id}/lyrics?format=LRC|TEXT&timeStamp=...&sign=...`, HMAC-SHA256 base64 от `${trackId}${timestamp}`, заголовок `X-Yandex-Music-Client: YandexMusicAndroid/24023621`. `download_url` скачивается без авторизации.
- **Прослушивания:** `POST /play-audio` — best-effort, ошибки подавляются.

Чистые функции разбора и сборки ссылок вынесены в `src/main/api/yandex-pure.ts` (без Electron и сети) и покрыты тестами; `src/main/api/yandex.ts` — сетевой слой.

### Локальный HTTP-API для MultiTool

Сервер поднимается только на `127.0.0.1:38491`; порт можно изменить переменной `MUSICGARDEN_API_PORT`. Токен создаётся при первом запуске в `api-token.txt` в `userData` и передаётся в заголовке `X-MusicGarden-Token` или `Authorization: Bearer`. Без токена доступен только `GET /api/health`.

| Метод и маршрут | Назначение |
|---|---|
| `GET /api/health` | проверка доступности, без токена |
| `GET /api/state` | текущее состояние плеера (трек, позиция, очередь, режимы, громкость) |
| `POST /api/command` | `action`: `toggle`, `play`, `pause`, `next`, `prev`, `seek`, `volume`; необязательное `value` |
| `POST /api/play`, `/api/pause`, `/api/toggle`, `/api/next`, `/api/prev` | короткие команды управления |
| `GET /api/liked` | лайкнутые треки; параметры `query`, `limit`, `offset`, `refresh=1` |
| `GET /api/collection` | сводка коллекции: количество лайков/дизлайков и плейлисты |
| `GET /api/collection/playlists` | список плейлистов |
| `GET /api/search` | поиск; параметры `q`, `limit` |
| `GET /api/playlists/{kind}` | плейлист с треками и `revision` |
| `POST /api/playlists` | создать плейлист, тело `{"title": "..."}` |
| `POST /api/playlists/{kind}/rename` | переименовать, тело `{"title": "..."}` |
| `DELETE /api/playlists/{kind}` | удалить плейлист |
| `POST /api/playlists/{kind}/tracks` | добавить трек (`trackId` + `albumId`) или массив `tracks` |
| `DELETE /api/playlists/{kind}/tracks/{index}` | удалить трек по индексу |

Коллекция кэшируется на 60 секунд; изменения состава плейлистов сбрасывают кэш. Ответы — JSON с полем `ok`.

### Звук, эквалайзер и визуализатор

- Звуковой граф: `<audio crossOrigin="anonymous">` → `MediaElementSource` → 6 `BiquadFilterNode` (60/250/1000/4000/8000/12000 Гц, low-shelf/peaking/high-shelf) → `AnalyserNode` (`fftSize: 256`, `smoothingTimeConstant: 0.72`) → `destination`.
- Граф создаётся лениво при первом старте трека; изменения эквалайзера применяются через `setTargetAtTime`, при выключенном эквалайзере усиления равны нулю.
- Визуализатор `Visualizer.tsx` — WebGL2-шейдер в концепции «Жидкое стекло»: стеклянная капля с подвижным контуром и замкнутое спектральное кольцо из 64 радиальных лучей. Бас расширяет и подсвечивает каплю, громкость ускоряет течение, высокие добавляют рябь и искры, басовый удар даёт мягкий пульс.
- При выключенной настройке показывается обычная обложка, при `prefers-reduced-motion` — статичный кадр, при недоступности WebGL работает 2D-резерв.
- `AnalyserNode` даёт `bass/lowMid/mid/high/level` с атакой 0.42 и спадом 0.09.

### Интерфейс и ассеты

- Концепция «Сад за стеклом»: одна большая обложка, одна стеклянная панель трека и парящая капсула навигации «Поиск · Коллекция · Волна · Сейчас». Сайдбара, сетки карточек и постоянного нижнего бара нет.
- Акценты меняют только CSS-переменные `--accent/-deep/-soft/-ink`, не перекрашивая фон, логотип и иллюстрации. Спокойный режим включает класс `calm` и заменяет фон сада однотонным туманом.
- Минимальный размер окна — 1040×690; `titleBarStyle: 'hidden'` с overlay.
- Доступность: `prefers-reduced-motion`, анимации 120–220 мс на `transform/opacity`, `aria-pressed`/`aria-label`/`title` у кнопок оценки, контраст текста на стекле не ниже 4.5:1.
- Компоненты: `App.tsx`, `AuthScreen`, `SearchSheet`, `CollectionView`, `QueueDrawer`, `SettingsDrawer`, `WaveView`, `LyricsDrawer`, `Visualizer`, `TrackList`, `FeedbackButtons`, `Cover`, `Icon`, `MiniPlayer`.
- Ассеты приложения (фон, логотип, иконки, пустое состояние) лежат в `assets/generated/app/` и импортируются через `src/renderer/src/assets.ts`; иконки сборки — `build/icon.ico` и `build/icon.png`; пайплайн обработки — `scripts/process-generated-assets.mjs`.

### Трей и мини-плеер

- Трей: `createTray()` в `src/main/index.ts`, иконка `build/icon.png` в разработке и `process.resourcesPath/icon.png` через `extraResources`; меню открыть/play-pause/next/prev/мини-плеер/выход.
- Закрытие и минимизация главного окна скрывают его в трей; реальный выход — через пункт «Выход».
- Мини-плеер: отдельное frameless-окно 340×148 (`?mini=1`), состояние приходит через IPC `mini:publish-state`/`mini:state`, команды — `mini:command` → `player:command`; открытие — кнопкой в шапке, из трея или `openMini()`.

### Команды

Требуется Node.js 20+ и Windows 10/11 x64.

```powershell
npm install
npm run dev          # разработка с HMR renderer
npm run typecheck    # TypeScript для main/preload и renderer
npm test             # модульные тесты
npm run build        # сборка в out/
npm run pack         # распакованная сборка в release/win-unpacked
npm run dist         # NSIS-установщик и portable exe в release/
npm run assets:process   # обработка оригиналов в assets/generated/app/
npm run assets:selftest  # проверка пайплайна ассетов на синтетике
```

После `npm run build` приложение можно запустить как `node_modules\electron\dist\electron.exe .` из корня проекта.

### Структура

```
src/
  main/
    index.ts              окно, IPC, жизненный цикл, трей, мини-плеер, HTTP-API
    auth.ts               OAuth Device Flow, safeStorage
    store.ts              settings.json
    history.ts            локальная история прослушивания
    playback.ts           очередь, позиция, сессия волны
    api/
      yandex.ts           сетевой слой (net.fetch)
      yandex-pure.ts      чистые функции разбора и подписи
  preload/
    index.ts              contextBridge: window.musicGarden
    index.d.ts            типы моста
  renderer/
    index.html
    src/
      App.tsx, main.tsx, styles.css, auth.css, assets.ts, format.ts
      components/         AuthScreen, SearchSheet, CollectionView, QueueDrawer,
                          SettingsDrawer, WaveView, LyricsDrawer, Visualizer,
                          TrackList, FeedbackButtons, Cover, Icon, MiniPlayer
  shared/contract.ts      типы IPC и данных
tests/
  yandex-pure.test.ts     разбор API, качество, настройки, лайки, плейлисты, волна, текст
  history.test.ts         запись, группировка, дедупликация, раздельные аккаунты
build/                    иконки electron-builder
assets/generated/
  app/                    готовые ассеты приложения и manifest.json
  originals/              исходные изображения
scripts/
  process-generated-assets.mjs  пайплайн обработки ассетов
```

### Тесты и проверки

- `npm test` — 13 тестов в `tests/yandex-pure.test.ts` и `tests/history.test.ts`: разбор поиска и аккаунта, выбор качества, CDN-ссылка, настройки, лайки, плейлисты, волна, тексты LRC и обычный текст, порядок треков, локальная история.
- `npm run typecheck` — проверка типов main/preload и renderer.
- `npm run build` и `npm run dist` — сборка приложения и установщиков.
- `npm run assets:selftest` — проверка размеров выходов, состава `icon.ico` и `manifest.json` на синтетических изображениях.

### Сборка и запуск

- `npm run dist` собирает `release/MuzykalnySad-0.2.0-x64.exe` (NSIS) и `release/MuzykalnySad-0.2.0-portable.exe`.
- Установщик ставит приложение в `%LOCALAPPDATA%\Programs\muzykalny-sad`, создаёт ярлыки в меню «Пуск» и на рабочем столе.
- Портативная версия хранит данные в `MuzykalnySadData` рядом с exe.
