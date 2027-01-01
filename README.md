# Сборка документации

Для сборки справочника используется [ProperDocs](https://properdocs.dev/).

## Linux

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r ./requirements.txt
```

## Windows

```sh
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r ./requirements.txt
```

Сборка проекта выполняется из корня репозитория:

```sh
properdocs build
```

Локальный сервер разработки с автоматической пересборкой:

```sh
properdocs serve
```

После запуска сайт доступен по адресу [http://127.0.0.1:8000/](http://127.0.0.1:8000/).

## Файлы для поиска и агентов

Сборка публикует `llms.txt`, `llms-full.txt`, `feed.xml`, `webmcp-catalog.json` и markdown-копию каждой страницы (`index.md` рядом с HTML). В HTML есть ссылки `rel="alternate"` на markdown и `rel="describedby"` на `llms.txt`. Sitemap берёт `lastmod` из даты последнего изменения исходников в git.

Скрипт `/webmcp.js` регистрирует WebMCP-инструменты страницы: поиск переводов, профиль, проекты, текущую статью и переход по сайту. Он поддерживает `window.toolManager` и пробный `document.modelContext`.
