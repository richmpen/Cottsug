# Cottsug — price list

Одностраничный сайт-прайс по макету из `сайт.pdf` / `условия.pdf`.

## Запуск

```bash
npm install
npm run dev      # http://localhost:5173 — разработка
npm run build    # готовый сайт в папке dist/
npm run preview  # проверить сборку локально
```

## Скрытые настройки (админка)

- **Открыть:** `Ctrl + Alt + Shift + C` (работает в любой раскладке). На телефоне — 5 быстрых тапов по капсуле со звездой под слайдером портфолио.
- **Пароль по умолчанию:** `cottsug-admin` — смени его во вкладке «Доступ» → «Сменить пароль» → «Опубликовать».
- **Портфолио:** перетащи картинки (или выбери файлы) — они сжимаются в браузере (до 2400 px, WebP) и получают превью. Порядок меняется стрелками или перетаскиванием, можно править описание и удалять работы.
- **Ссылки:** Order / Instagram / X / TikTok.
- Все изменения сохраняются одной кнопкой **«Опубликовать»**.

Как сохраняется:
- локально (`npm run dev`) — сразу в папку проекта (`content/`, `public/works/`), страница перезагружается;
- на GitHub Pages — коммитом в репозиторий через GitHub API, после чего GitHub Actions пересобирает сайт (1–2 минуты).

**GitHub-токен** вставляется **один раз** (вкладка «Доступ» → «Сохранить для всех устройств»; инструкция там же: fine-grained token → только репозиторий `Cottsug` → *Contents: Read and write*). Панель шифрует его паролем (AES-256-GCM, ключ из пароля через PBKDF2, 600 000 итераций) и кладёт только шифротекст в `content/vault.json`. На любом другом устройстве достаточно войти по паролю — токен расшифруется и подставится сам. При смене пароля токен перешифровывается автоматически; «Удалить везде» стирает его со всех устройств.

> Зашифрованный токен лежит в открытом репозитории, поэтому его защита = стойкость пароля. Используй длинный пароль (например, 3–4 случайных слова), а не короткое слово.

## Контент

```
content/works.json   работы портфолио (src, thumb, width, height, alt)
content/site.json    ссылки и адрес сайта
content/admin.json   репозиторий, ветка, хеш пароля
content/vault.json   GitHub-токен, зашифрованный паролем
public/works/        файлы работ
```

Тексты прайса и условий — в `index.html`.

## Публикация на GitHub Pages

Репозиторий: `https://github.com/richmpen/Cottsug`. Сайт будет по адресу `https://richmpen.github.io/Cottsug/`.

```bash
git init
git add .
git commit -m "Cottsug price list"
git branch -M main
git remote add origin https://github.com/richmpen/Cottsug.git
git push -u origin main
```

Затем в репозитории: **Settings → Pages → Build and deployment → Source: GitHub Actions**. Каждый push в `main` (в том числе из админки) собирает и выкладывает сайт (`.github/workflows/deploy.yml`).

PDF-исходники дизайнера и оригинальные шрифты в репозиторий не попадают (`.gitignore`) — PDF весят 200 МБ, GitHub такие файлы не принимает; сайту нужны только оптимизированные файлы из `public/`.

## Стек

- **Vite** — сборка и dev-сервер (относительный `base`, работает в подпапке GitHub Pages)
- **GSAP** (ScrollTrigger, SplitText) — интро, появление секций, конверт, слайдер, FLIP-переходы в полноэкранный просмотр
- **Lenis** — плавный скролл и якоря с учётом шапки
- Ванильный JS + современный CSS (fluid-масштаб от макета 1440, container queries, backdrop-filter)

## Структура

```
index.html              разметка и тексты
content/                данные, которые редактирует админка
src/main.js             точка входа (+ скрытый вызов админки)
src/js/                 header · hero · reveals · slider · gallery · envelope · scroll
src/js/admin/           админка (грузится только по сочетанию клавиш)
src/styles/main.css     стили (макет 1440 → планшет 1180 → мобильный 390)
public/                 оптимизированные ассеты (WebP, WOFF2)
tools/build_assets.py   пайплайн ассетов из PDF дизайнера
tools/envelope.py       разбор конверта на клапан / карман / изнанку
tools/shoot.mjs         скриншоты для визуальной проверки (puppeteer + Chrome)
```

## Пересборка картинок из макета

PDF дизайнера сохранены из Photoshop «с возможностью редактирования» — внутри лежит полный PSD со слоями. `tools/build_assets.py` достаёт его и собирает все картинки.

```bash
pip install pymupdf psd-tools opencv-python pillow numpy fonttools brotli
python tools/build_assets.py            # всё
python tools/build_assets.py envelope   # только конверт
```
