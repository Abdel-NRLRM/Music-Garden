# AGENTS.md

Проект: **Музыкальный Сад** (version 0.2.0) — персональный Electron-клиент Яндекс Музыки для Windows 10/11 с интерфейсом «Сад за стеклом». Интерфейс и документация — на русском. Автор — NRLRM. Приложение личное, неофициальное.

## Текущее состояние

Внутренние идентификаторы: `appId: ru.muzykalnysad.app`, мост `window.musicGarden`, тип `MusicGardenApi`, папки данных `%APPDATA%\MuzykalnySad` и `MuzykalnySadData` рядом с portable exe. Не возвращайте прежние имена и не публикуйте в репозитории личные данные владельца (подписки, плейлисты, треки, статистику, ники, локальные пути и т. п.).

Реализовано: вход, поиск (треки, альбомы, исполнители), воспроизведение, очередь, раздел **«Коллекция» / «Мой сад»** с любимыми треками и плейлистами, лайки/дизлайки на экране «Сейчас», в поиске, коллекции и очереди, **«Моя волна»** с настройками разнообразия/языка и обратной связью, **синхронизированные тексты песен**, **история прослушивания**, **визуализатор на месте обложки**, **шестиполосный эквалайзер**, трей, мини-плеер, сохранение состояния очереди/позиции/волны, lossless через `/get-file-info`, порционная подгрузка больших списков и локальный HTTP-API для MultiTool.

Ещё не реализовано: Ynison-синхронизация. История прослушивания ведётся локально в приложении; серверная ручка Яндекса `/music-history` не обновляется даже при ответе `"ok"` на `POST /play-audio`.

Lossless: `getStream(..., 'lossless')` сначала вызывает `GET /get-file-info` с HMAC-подписью (`FILE_INFO_SIGN_KEY`, `X-Yandex-Music-Client: YandexMusicDesktopAppWindows/5.95.0`, параметры `ts/trackId/quality=lossless/codecs/transports=raw/sign`) и при ошибке/отсутствии файла откатывается на `/download-info`. Пагинация больших списков — `TrackList.tsx` показывает по 100 треков с кнопкой «Показать ещё». Цитаты из экрана «Сейчас» удалены (`.gg-desc`).

Коннект с MultiTool — локальный HTTP API в `src/main/index.ts` (`startControlServer`, `handleControlRequest`) на `127.0.0.1:38491` (`MUSICGARDEN_API_PORT`), токен в `api-token.txt` в userData, проверка `X-MusicGarden-Token`/`Authorization: Bearer` (кроме `/api/health`). Маршруты: `GET /api/health`, `/api/state`, `/api/liked` (query/limit/offset/refresh), `/api/collection`, `/api/collection/playlists`, `/api/search?q&limit`, `GET /api/playlists/{kind}`, `POST /api/playlists`, `POST /api/playlists/{kind}/rename`, `DELETE /api/playlists/{kind}`, `POST /api/playlists/{kind}/tracks`, `DELETE /api/playlists/{kind}/tracks/{index}`, `POST /api/command`, `/api/play|pause|toggle|next|prev`. Коллекция кэшируется на 60 с (`getCollectionCached`, `invalidateCollectionCache`); renderer публикует состояние через `control:publish`, команды получает через `control:command` в App.

Плейлисты: `createPlaylist`/`renamePlaylist`/`deletePlaylist`/`addTrackToPlaylist`/`removeTrackFromPlaylist` в `src/main/api/yandex.ts`; правки состава идут через `POST /users/{uid}/playlists/{kind}/change-relative` (форма `revision`, `diff`; delete — `from=index`, `to=index+1` с `tracks`), создание — `/playlists/create` (`title`, `visibility=private`), переименование — `/playlists/{kind}/name`, удаление — `/playlists/{kind}/delete`; в `ParsedPlaylistDetail` добавлен `revision`. UI в `CollectionView.tsx` (создание/переименование/удаление, удаление трека кнопкой в строке) и пикер «В плейлист» на экране «Сейчас».

Состояние плеера: `PlaybackStore` в `src/main/playback.ts` (`playback-<uid>.json` в userData; очередь, `currentIndex`, `currentTime`, shuffle/repeat, `waveSession`, `waveTracks`; лимит 2000 треков). Renderer восстанавливает состояние после входа, сохраняет при изменениях, раз в 5 с и перед выгрузкой; при первом play продолжает с сохранённой позиции (`pendingResumeRef`).

Трей и мини-плеер: `createTray()` в `src/main/index.ts` (иконка `build/icon.png` в dev и `process.resourcesPath/icon.png` через `extraResources`; меню открыть/play-pause/next/prev/мини-плеер/выход). Закрытие и минимизация главного окна скрывают его в трей; реальный выход — через пункт «Выход». Мини-плеер — отдельное frameless-окно 340×148 (`?mini=1`, `MiniPlayer.tsx`, `main.tsx`), состояние приходит через IPC `mini:publish-state`/`mini:state`, команды — `mini:command` → `player:command` в главное окно; открытие — кнопкой в шапке, из трея или `openMini()`.

## Команды

```powershell
npm run dev         # разработка
npm run typecheck   # tsc для node/web
npm test            # Vitest
npm run build       # electron-vite build → out/
npm run pack        # unpacked-сборка → release/win-unpacked
npm run dist        # NSIS + portable → release/
npm run assets:process   # оригиналы nano-banana → assets/generated/app/
npm run assets:selftest  # проверка пайплайна на синтетических картинках
```

Пайплайн ассетов: `scripts/process-generated-assets.mjs`, инструкция — `assets/generated/README.md`. Входные имена без расширения: `garden-bg`, `logo`, `empty-state`. Выходы: `garden-bg-1600x1000.webp`, `logo-256.png`, `logo-128/64/32.webp`, `icon.ico`, `empty-state-360x250.webp`, `manifest.json`. `sharp` — только devDependency.

## Архитектура и правила

- Три процесса: `src/main`, `src/preload`, `src/renderer`. Renderer не получает Node, `fs` и токен. Всё системное — через `window.musicGarden` (типы в `src/shared/contract.ts`, реализация в preload, обработчики в main).
- `BrowserWindow`: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; навигация и `window.open` ограничены, внешние ссылки идут через `shell.openExternal`. Размер по умолчанию 1280×820, минимум 1040×690; `titleBarStyle: 'hidden'` + overlay.
- Сеть API — только в main через `net.fetch` (системный прокси Chromium). Не заменяйте на Node `fetch`.
- `src/main/api/yandex-pure.ts` — чистые функции без Electron и сети; новую логику разбора добавляйте туда и покрывайте тестами. `yandex.ts` — тонкий сетевой слой; использует `net.fetch`, form-urlencoded POST, чанки по 50 для `POST /tracks`.
- Токен: только в памяти main + `safeStorage.encryptString` в `userData/auth.bin`. Никогда не логируйте токен, не кладите его в renderer, localStorage, settings.json или репозиторий. Не добавляйте реальные токены и персональные данные в код/тесты/документацию.
- `settings.json` содержит громкость, качество, акцент (`peach | sage | blue | rose`), `calmBackground`, `waveDiversity` (`default | discover | favorite | popular`), `waveLanguage` (`any | russian | not-russian`), `visualizer`, `equalizerEnabled` и `equalizerBands` (6 значений ±12 дБ); неизвестные значения при чтении и записи игнорируются. Данные лежат в `%APPDATA%\MuzykalnySad` (или `MuzykalnySadData` рядом с portable exe).
- IPC-каналы: `auth:*`, `music:*`, `collection:*`, `settings:*`, `window:*`. Параметры валидируются в main; ошибки возвращаются с понятным русским текстом.
- OAuth Device Flow: `https://oauth.yandex.ru/device/code` и `/token`, публичный `client_id` Android-приложения (константы в `auth.ts`), `device_id: 'music-garden-desktop-client'`, `device_name: 'Музыкальный Сад'`. Не придумывайте альтернативный «вход по паролю».
- Воспроизведение: `GET /tracks/{id}/download-info` → выбор потока → XML по `downloadInfoUrl` → MD5-подпись → `get-mp3`. Ссылка живёт около минуты, запрашивайте перед стартом.
- Коллекция и лайки: `GET /users/{uid}/likes/tracks` и `dislikes/tracks` возвращают `library.tracks` (TrackShort); `GET /users/{uid}/playlists/list` — плейлисты; `GET /users/{uid}/playlists/{kind}` — детали; полные треки — `POST /tracks` с form-urlencoded `track-ids` (несколько значений). Лайк/дизлайк — `POST /users/{uid}/likes|dislikes/tracks/add-multiple` и `/remove` с `track-ids = trackId:albumId` (если альбом известен). Снятие (`none`) чистит обе отметки; ошибки 400/404 при снятии отсутствующей отметки считаются нефатальными.
- «Моя волна»: `POST /rotor/session/new` JSON `{seeds:['user:onyourwave', ...], includeTracksInResponse:true}` → `{radioSessionId, batchId, sequence}`; следующая порция — `POST /rotor/session/{id}/tracks` JSON `{queue:[id:album,...]}`; обратная связь — `POST /rotor/session/{id}/feedback` JSON `{event:{type,timestamp,trackId?,totalPlayedSeconds?}, batchId?}` с типами `radioStarted/trackStarted/trackFinished/skip/like/unlike/dislike/undislike`. Сиды настроек: `settingDiversity:default|discover|favorite|popular`, `settingLanguage:any|russian|not-russian`. При `unknownSession` показывается ошибка «Сессия волны устарела». Очередь волны пополняется по окончании последнего трека; при повторном запуске создаётся новая сессия.
- Тексты песен: `GET /tracks/{id}/lyrics?format=LRC|TEXT&timeStamp=...&sign=...`, подпись HMAC-SHA256 base64 от `${trackId}${timestamp}` ключом Android-приложения `p93jhgh689SBReK6ghtw62`; запрос идёт с `X-Yandex-Music-Client: YandexMusicAndroid/24023621` (не с десктопным заголовком, иначе 403). `download_url` из ответа скачивается без авторизации; `parseLyricsText` поддерживает LRC с несколькими метками и обычный текст; при отсутствии текста — 404 и понятное сообщение. Ключ может устареть при обновлении официального клиента.
- История: локальная, `HistoryStore` в `src/main/history.ts`; файл `history-<uid>.json` в `userData`, до 5000 записей и 180 дней. Renderer в `playAt` после успешного `audio.play()` вызывает `window.musicGarden.recordHistory(track)` → IPC `history:add`; main нормализует снимок трека и пишет запись. Внутри дня трек дедуплицируется по id (остаётся последнее прослушивание), дни группируются по локальной дате и отдаются от новых к старым через `history:get`. Вкладка «История» в `CollectionView` перечитывает локальную историю при открытии вкладки/возврате в коллекцию. `POST /play-audio` (`history:report`) остаётся best-effort для волны/рекомендаций (шлёт уникальный `play-id`, `from`, длительности); ручка `/music-history` и её парсер удалены из проекта, так как серверная история не обновлялась.
- Интерфейс — «Сад за стеклом»: одна большая обложка + одна стеклянная панель трека + парящая капсула навигации; без сайдбара, сетки карточек и постоянного нижнего бара. Стеклянных слоёв только два; спокойный фон включает класс `calm` и скрывает фото сада. Акцент меняет только UI-переменные `--accent/-deep/-soft/-ink`, не перекрашивает арт и обложки.
- Звуковой граф: `<audio crossOrigin="anonymous">` → `MediaElementSource` → 6 `BiquadFilterNode` (60/250/1000/4000/8000/12000 Гц, low-shelf/peaking/high-shelf) → `AnalyserNode` (fftSize 256, smoothingTimeConstant 0.72) → `destination`. Граф создаётся лениво в `ensureAudioGraph()` при первом старте трека; изменения эквалайзера применяются через `setTargetAtTime`, при выключенном эквалайзере все усиления 0. `Visualizer.tsx` — квадратный canvas на месте обложки (`gg-cover-visualizer`) в концепции «Жидкое стекло»: WebGL2-фрагментный шейдер рисует стеклянную каплю в центре и замкнутое спектральное кольцо из 64 радиальных лучей; контур капли подвижный, кольцо остаётся ровным кругом. Есть 2D-fallback и уважение `prefers-reduced-motion`.
- Компоненты renderer: `App.tsx` (состояние, плеер, Web Audio, коллекция, поиск, волна, очередь, текст), `components/CollectionView.tsx` (вкладки «Мне нравится», «Плейлисты», «История»), `WaveView.tsx`, `LyricsDrawer.tsx`, `Visualizer.tsx`, `TrackList.tsx`, `FeedbackButtons.tsx`, `SearchSheet.tsx`, `QueueDrawer.tsx`, `SettingsDrawer.tsx`, `AuthScreen.tsx`, `Cover.tsx`, `Icon.tsx`, `MiniPlayer.tsx`. Оценки трека переиспользуют `FeedbackButtons` и один обработчик `handleFeedback` с оптимистичным обновлением и откатом при ошибке; для треков волны он дополнительно шлёт `like/unlike/dislike/undislike` в rotor-сессию. `WaveView` меняет настройки через `persistSettings`; `LyricsDrawer` подсвечивает активную строку по `currentTime` и перематывает по клику; история использует `formatHistoryDate`.
- Логотип и иллюстрации внутри приложения (кроме обложек альбомов) — **только сгенерированные изображения**. Оригиналы в `assets/generated/originals/` в сборку не входят; renderer импортирует только файлы из `assets/generated/app/` через `src/renderer/src/assets.ts`. UI-иконки (heart, dislike и т.п.) — допустимые SVG-иконки интерфейса, не иллюстрации.
- Доступность: `prefers-reduced-motion` обязателен; анимации 120–220 мс на `transform/opacity`; основные действия — не больше трёх кликов; контраст текста на стекле не ниже 4.5:1; у кнопок оценки есть `aria-pressed`, `aria-label` и `title`.
- Зависимости минимальны: React, TypeScript, electron-vite, electron-builder, Vitest. Не тащите тяжёлые библиотеки без пользы.
- Лицензия проекта: GPL-3.0-only ([LICENSE](LICENSE)). Предпочитайте собственные реализации; при использовании стороннего кода проверяйте совместимость лицензий, сохраняйте уведомления об авторстве и соблюдайте условия распространения. Условия использования графики и фирменного оформления указаны в [README.md](README.md).
- Секреты: OAuth-креды в `auth.ts` — публичные креды официального приложения, не считать их приватными; новых секретов в репозиторий не добавлять.
- В репозиторий не входят локальные дизайн-макеты (`design/`), исследования (`research/`), сборки (`release/`), `out/`, `node_modules/` и файлы данных пользователя.

## Проверка перед завершением изменения

1. `npm run typecheck`
2. `npm test`
3. `npm run build`; при изменении упаковки/имени/версии — `npm run pack` или `npm run dist`.
4. Для UI: запустить собранное приложение, убедиться, что окно открывается с заголовком «Музыкальный Сад», ошибок в логе нет. Новые функции проверять вручную и честно указывать, что не проверено. Временные скрипты держите вне проекта и закрывайте окно после проверки.
5. Обновить README.md и этот файл, если изменились команды, архитектура, дизайн-решение или состояние функций; удалять неиспользуемый код и стили.

## Дорожная карта

1. ~~Базовый интерфейс «Сад за стеклом» в React; коллекция, лайки/дизлайки и плейлисты~~ — сделано.
2. ~~«Моя волна» с настройками и обратной связью; синхронизированные тексты; история прослушивания; визуализатор на месте обложки; эквалайзер; чистка шапки; увеличенный значок~~ — сделано; история переведена на локальное хранение в приложении.
3. Трей, мини-плеер, сохранение состояния очереди/позиции/волны, lossless через `/get-file-info`, пагинация и HTTP-API для MultiTool — реализованы.
4. Ynison-синхронизация за флагом доступности; запуск пересобранных NSIS/portable установщиков и ручная проверка пустого поиска/сетевых ошибок в UI.
5. После стабилизации — пересобрать установщик и portable, проверить экран входа после выхода, пустой поиск, сетевые ошибки, `reportPlay` и длительное воспроизведение.
6. Поддерживать README/AGENTS в актуальном состоянии и удалять неиспользуемый код при замене функций.
