# Промпты для nano-banana · «Сад за стеклом»

Три актива под утверждённый макет «Сад за стеклом». Промпты написаны на английском — так стабильнее для генерации изображений; hex-коды палитры можно оставить как есть.

Сгенерируйте по 2–4 варианта каждого актива, выберите самый спокойный и чистый, затем сохраните оригиналы в `assets/generated/originals/` под именами из таблицы и запустите `npm run assets:process` (см. [`README.md`](README.md)).

| Актив | Имя файла | Формат | Ориентация | Минимум | Лучше генерировать |
|---|---|---|---|---|---|
| Фон сада | `garden-bg.png` | PNG/JPG/WebP | 16:10 | 1600×1000 | 1920×1200 |
| Логотип | `logo.png` | PNG/JPG/WebP | 1:1 | 256×256 | 1024×1024 |
| Пустое состояние | `empty-state.png` | PNG/JPG/WebP | 13:9 | 360×250 | 520×360 или 1040×720 |

---

## 1. Фон сада · `garden-bg.png`

**Задача:** тихий сад за стеклом после дождя, пастельная акварель, мягкий фокус. В приложении фон будет уменьшен до 1600×1000, размыт (~14 px) и показан с прозрачностью ~0.55, поэтому не нужны мелкие детали и резкие контуры. Слева по центру и справа оставить спокойные зоны под обложку и стеклянную панель. Без панды, людей и текста.

```text
Soft hand-painted watercolor background of a quiet garden seen through a slightly fogged window after rain, late evening, full-screen app backdrop. Pastel palette: misty sage green #9FB79F, pale eucalyptus #EEF2EC, warm peach glow #F4CDB7, muted rain blue #C9DDE2, deep forest green accents #2F4538. Large loose washes, blurred layered foliage silhouettes, faint condensation and a few tiny raindrops on glass, gentle diffused light from the upper right. Calm, airy, low-contrast, soft focus, no sharp detail and no focal object; keep the left-center and right areas quiet and uncluttered so a large album cover and a translucent glass panel can sit on top. Loose watercolor and gouache, visible paper grain, not photorealistic. 16:10 aspect ratio, 1920×1200.

Avoid: any text, letters, numbers, logos, watermark, UI, frames, borders, red panda, animals, people, sharp vector shapes, 3D render, neon colors, heavy dark areas, busy flower beds, high contrast.
```

**Проверка кандидата:** нет текста и водяных знаков; фон не пёстрый; после размытия остаются крупные мягкие зелёные, персиковые и туманные пятна; тёмных участков мало.

---

## 2. Логотип · `logo.png`

**Задача:** спокойная эмблема для шапки и иконки Windows — красная панда, свернувшаяся на подоконнике. Тонкая тёплая линия + мягкая акварельная заливка. Не мультяшно, без больших блестящих глаз и лишних предметов. Должен читаться в 32×32. Если nano-banana умеет прозрачный фон — попросите прозрачность; если нет, подойдёт ровный кремовый фон, как в промпте.

```text
Minimal emblem-style illustration for a cozy personal music player: a red panda curled up asleep on a windowsill, drawn with a delicate warm dark-brown ink line and soft watercolor washes. Compact rounded silhouette, large ringed tail curling around the body, calm closed eyes, small ears; a few subtle sage leaves tucked near the tail. Palette: terracotta rust #D88B67, warm cream #F4EBE3, muted sage #9FB79F, warm brown line #4A3B32. Refined, quiet, cozy, not cartoonish and not childish. Centered composition with generous even margins, isolated on a flat uniform warm cream background #F4EBE3, no background texture, no gradient, no cast shadow. Crisp simple shapes that stay readable at 32×32 px. Square 1:1, 1024×1024 or larger.

Avoid: text, letters, numbers, logos, wordmarks, borders, frames, badges, watermark, extra objects, sparkles, drop shadows, 3D render, glossy anime eyes, oversized head, busy detail, photorealistic fur.
```

**Проверка кандидата:** силуэт читается без подписи; нет текста и рамки; фон ровный; после уменьшения до 32×32 остаётся узнаваемая панда с хвостом.

---

## 3. Пустое состояние · `empty-state.png`

**Задача:** тёплая акварельная сцена для пустого поиска/коллекции: красная панда среди растений поливает росток из маленькой лейки. Спокойное, нежное настроение; композиция по центру, с воздухом; фон однотонный светло-кремовый. Используется только в пустом состоянии, уменьшается до 360×250.

```text
Warm watercolor illustration for the empty state of a pastel music app: a red panda sitting among potted plants and soft leaves, gently watering a small green plant with a tiny watering can. Calm, tender, slightly sleepy mood; loose warm dark-brown ink line and soft watercolor washes; not cartoonish and not exaggerated. Palette: sage green #9FB79F, mist white #EEF2EC, peach light #F4CDB7, rain blue #C9DDE2, terracotta rust #D88B67, warm cream #F4EBE3. Centered composition with breathing room, readable at small size. Flat soft warm cream background #F4EBE3, no detailed scene. 13:9 aspect ratio, 520×360 or larger (1040×720 ideal).

Avoid: text, letters, numbers, logos, borders, frames, watermark, extra animals, people, complex background, neon colors, 3D render, oversized glossy eyes, busy detail, hard black outlines.
```

**Проверка кандидата:** панда и лейка понятны без подписи; нет текста; фон спокойный; сцена не перегружена и не выглядит как детская картинка.

---

## После генерации

1. Сохраните выбранные оригиналы в `assets/generated/originals/`:
   - `garden-bg.png`
   - `logo.png`
   - `empty-state.png`
2. Из корня проекта выполните:

```powershell
npm run assets:process
```

3. Готовые файлы появятся в `assets/generated/app/`:

| Файл | Размер | Назначение |
|---|---|---|
| `garden-bg-1600x1000.webp` | 1600×1000 | фон главного экрана, blur 14 px (настраивается) |
| `logo-256.png` | 256×256 | основа иконки и крупного логотипа |
| `logo-128.webp`, `logo-64.webp`, `logo-32.webp` | 128/64/32 | логотип в шапке |
| `icon.ico` | 16, 24, 32, 48, 64, 128, 256 | иконка окна и установщика |
| `empty-state-360x250.webp` | 360×250 | иллюстрация пустого состояния |

4. Оригиналы больших генераций остаются в `assets/generated/originals/` и не попадают в сборку приложения: `electron-builder` включает только `out/**/*` и `package.json`.

Если фон получился слишком размытым или, наоборот, слишком детальным, размытие можно изменить без повторной генерации:

```powershell
npm run assets:process -- --bg-blur 10
npm run assets:process -- --no-bg-blur
```
