"""Build-time discovery layer for search engines and AI agents.

Generates JSON-LD, markdown copies, llms.txt, RSS, honest sitemap dates,
visible source notes, and a WebMCP catalog. Does not invent translator commentary.
"""

from __future__ import annotations

import html
import json
import logging
import re
import subprocess
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote, unquote, urljoin
from xml.sax.saxutils import escape as xml_escape

log = logging.getLogger("mkdocs.hooks.ai_discovery")

SITE_URL = "https://bnd.by/"
PERSON_NAME = "Юрий Бондаренко"
PERSON_ID = "https://bnd.by/#person"
WEBSITE_ID = "https://bnd.by/#website"
EMAIL = "info@bnd.by"
PHONE = "+375 29 715-90-66"
PHONE_TEL = "+375297159066"
SAME_AS = [
    "https://github.com/bndby",
    "https://www.linkedin.com/in/bndby/",
    "https://getmentor.dev/mentor/iuriy-bondarenko-4234",
]
PROFILE = {
    "name": PERSON_NAME,
    "title": "Software Engineer",
    "summary": (
        "Software Engineer с 20+ годами опыта разработки приложений под различные "
        "платформы. Основная специализация: веб и мобайл, высоконагруженные UI, "
        "производительность и кроссплатформенные интерфейсы. Последние годы работает "
        "в игровой индустрии (Lesta Games, Wargaming)."
    ),
    "skills": [
        "JavaScript",
        "TypeScript",
        "Python",
        "Node.js",
        "PHP",
        "React",
        "Vue",
        "Angular",
        "HTML5",
        "CSS3",
        "Coherent Gameface",
        "Webpack",
        "Vite",
        "Rspack",
        "Git",
        "MySQL",
        "WAI-ARIA",
    ],
    "experience": [
        {
            "company": "Lesta Games",
            "period": "Август 2022 — настоящее время",
            "role": "Software Engineer",
        },
        {
            "company": "Wargaming",
            "period": "Май 2020 — Август 2022",
            "role": "Software Engineer",
        },
        {
            "company": "BN Studio",
            "period": "Апрель 2017 — Май 2020",
            "role": "Software Engineer",
        },
        {
            "company": "Клен, Creative People, Студия Артемия Лебедева",
            "period": "2006 — 2017",
            "role": "Software Engineer",
        },
    ],
    "cv_url": "https://bnd.by/cv/",
    "home_url": SITE_URL,
}
PROJECTS = [
    {
        "name": "Доки",
        "description": "Справочники по HTML+CSS, Typescript, Angular, React, React Native, PWA, NodeJS и XSLT.",
        "links": [
            {"label": "HTML+CSS", "url": "https://hcdev.ru/"},
            {"label": "Typescript", "url": "https://scriptdev.ru/"},
            {"label": "Angular", "url": "https://angdev.ru/"},
            {"label": "React", "url": "https://reactdev.ru/"},
            {"label": "React Native", "url": "https://reactnativedev.ru/"},
            {"label": "PWA", "url": "https://pwadev.ru/"},
            {"label": "NodeJS", "url": "https://nodejsdev.ru/"},
            {"label": "XSLT", "url": "https://xsltdev.ru/"},
        ],
    },
    {
        "name": "Фуфломицины",
        "description": "Приложения для проверки псевдо-лекарств.",
        "links": [
            {"label": "PWA", "url": "https://fuflomycin.ru/"},
            {
                "label": "Android",
                "url": "https://play.google.com/store/apps/details?id=com.fuflomycin_rn&hl=ru",
            },
            {"label": "Github", "url": "https://github.com/fuflomycin"},
        ],
    },
    {
        "name": "Игральные кубики",
        "description": "Приложения для бросков игральных костей.",
        "links": [
            {
                "label": "Android",
                "url": "https://play.google.com/store/apps/details?id=by.bnd.kubiki",
            },
            {"label": "PWA", "url": "https://kubiki.pages.dev/"},
            {"label": "Github", "url": "https://github.com/bndby/kubiki"},
        ],
    },
    {
        "name": "Opennext Cloudflare PWA",
        "description": (
            "Демонстрация возможностей PWA-приложений на базе OpenNext "
            "и воркеров Cloudflare."
        ),
        "links": [
            {"label": "PWA", "url": "https://opennext-pwa.bnd.workers.dev/"},
            {"label": "Github", "url": "https://github.com/bndby/opennext-pwa"},
        ],
    },
    {
        "name": "use-server-sent-event",
        "description": "React hook для обработки Server-Sent Events (SSE).",
        "links": [
            {"label": "NPM", "url": "https://www.npmjs.com/package/use-server-sent-event"},
            {"label": "Github", "url": "https://github.com/bndby/use-server-sent-event"},
        ],
    },
]

CATEGORY_DESCRIPTIONS = {
    "ai": "Переводы и заметки об искусственном интеллекте: LLM, агенты, MCP и инструменты разработки.",
    "js": "Переводы и заметки о JavaScript и TypeScript: ошибки, роутинг, Temporal, Web Components.",
    "react": "Переводы и заметки о React: компоненты, эффекты, concurrent UI и экосистема библиотек.",
    "css": "Переводы о CSS и View Transitions.",
    "pwa": "Переводы о Progressive Web Apps, установке приложений и Trusted Web Activity.",
    "tools": "Переводы об инструментах разработки: наблюдаемость и GritQL.",
    "квант": "Переводы курсов IBM по основам квантовой информации и квантовым алгоритмам.",
}

CATEGORY_TITLES = {
    "ai": "AI",
    "js": "JS",
    "react": "React",
    "css": "CSS",
    "pwa": "PWA",
    "tools": "Tools",
    "квант": "Квант",
}

URL_RE = re.compile(r"https?://[^\s<>\)\]\"']+")
FRONT_MATTER_RE = re.compile(r"\A---\n.*?\n---\n", re.S)
H1_RE = re.compile(r"^# .+$", re.M)
MORE_RE = re.compile(r"^<!-- more -->\s*$", re.M)
SOURCE_LINE_RE = re.compile(
    r"(Источник\s*[:—-]|Оригинал(?:ьная статья| статьи)?\s*[:—-]?|Оригинал статьи)",
    re.I,
)
SKIP_SOURCE_RE = re.compile(r"Источник изображения|Источник истины", re.I)
SOURCES_HEADING_RE = re.compile(r"^(?:#{1,3}\s+)?Источники\b", re.I)
TRANSLATION_HINT_RE = re.compile(
    r"(Источник\s*[:—-]|Оригинал|Оригинальная статья|Сводный перевод|Перевод\s*\[)",
    re.I,
)

_state: dict[str, Any] = {
    "root": None,
    "pages": {},
    "markdown": {},
    "git_dates": {},
    "git_complete": None,
    "post_dates": {},
}


def on_config(config):
    _state["root"] = Path(config.config_file_path).resolve().parent
    _state["pages"] = {}
    _state["markdown"] = {}
    _state["git_dates"] = {}
    _state["git_complete"] = None
    _state["post_dates"] = {}
    return config


def on_page_markdown(markdown, *, page, config, files):
    src = _src_uri(page)
    if src:
        _state["markdown"][src] = markdown

    if not _is_post(page):
        return markdown

    if src:
        _state["post_dates"][src] = _meta_date(page)

    sources, kind = _classify_sources(markdown, page)
    page.meta["ai_sources"] = sources
    page.meta["ai_kind"] = kind
    note = _source_note(page, sources, kind)
    if not note:
        return markdown
    updated = _insert_note(markdown, note)
    if src:
        _state["markdown"][src] = updated
    return updated


def on_page_context(context, *, page, config, nav):
    _apply_page_meta(page)
    return context


def on_post_page(output, *, page, config):
    _apply_page_meta(page)
    record = _page_record(page, config)
    _state["pages"][record["url"]] = record
    return _rewrite_html(output, page, record)


def on_post_build(config):
    site_dir = Path(config.site_dir)
    pages = list(_state["pages"].values())
    posts = [page for page in pages if page["kind"] == "post"]
    posts.sort(key=lambda item: item.get("date") or "", reverse=True)

    _write_markdown_copies(site_dir, pages, posts)
    _write_llms(site_dir, pages, posts)
    _write_feed(site_dir, posts)
    _rewrite_sitemap(site_dir, pages)
    _write_webmcp_catalog(site_dir, pages, posts)
    _write_redirect(site_dir)
    log.info("AI discovery files written for %s pages", len(pages))


def _src_uri(page) -> str:
    file = getattr(page, "file", None)
    return getattr(file, "src_uri", "") or ""


def _is_post(page) -> bool:
    return _src_uri(page).startswith("posts/")


def _page_url(page) -> str:
    url = unquote(page.url or "")
    if url and not url.endswith("/") and not url.endswith(".html"):
        url += "/"
    return url


def _abs_url(path: str) -> str:
    return urljoin(SITE_URL, path)


def _markdown_href(page_url: str) -> str:
    if not page_url:
        return _abs_url("index.md")
    return _abs_url(page_url + "index.md")


def _meta_date(page) -> str | None:
    value = page.meta.get("date") if page.meta else None
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()[:10]
    text = str(value).strip()
    return text[:10] if text else None


def _git_history_complete() -> bool:
    cached = _state.get("git_complete")
    if cached is not None:
        return bool(cached)
    root = _state["root"]
    complete = False
    if root is not None:
        try:
            out = subprocess.check_output(
                ["git", "rev-parse", "--is-shallow-repository"],
                cwd=root,
                stderr=subprocess.DEVNULL,
                text=True,
            ).strip()
            complete = out == "false"
        except (OSError, subprocess.CalledProcessError):
            complete = False
    _state["git_complete"] = complete
    if not complete:
        log.info("Git history is shallow or unavailable; sitemap dates fall back to front matter")
    return complete


def _git_date(rel_path: str) -> str | None:
    if not _git_history_complete():
        return None
    cache = _state["git_dates"]
    if rel_path in cache:
        return cache[rel_path]
    root = _state["root"]
    date = None
    if root is not None:
        try:
            out = subprocess.check_output(
                ["git", "log", "-1", "--format=%cs", "--", rel_path],
                cwd=root,
                stderr=subprocess.DEVNULL,
                text=True,
            ).strip()
            date = out or None
        except (OSError, subprocess.CalledProcessError):
            date = None
    cache[rel_path] = date
    return date


def _category_folder(slug: str | None) -> str | None:
    if slug == "квант":
        return "quantum"
    return slug


def _post_front_matter_dates(folder: str | None = None) -> list[str | None]:
    dates = []
    for src, date in _state["post_dates"].items():
        if folder and _post_category_dir(src) != folder:
            continue
        dates.append(date)
    return dates


def _latest(dates: list[str | None]) -> str | None:
    present = [item for item in dates if item]
    return max(present) if present else None


def _clean_url(url: str) -> str:
    return url.rstrip(".,;:)>]")


def _extract_urls(text: str) -> list[str]:
    found = []
    seen = set()
    for raw in URL_RE.findall(text):
        url = _clean_url(raw)
        if "perplexity.ai/search/" in url:
            continue
        if url not in seen:
            seen.add(url)
            found.append(url)
    return found


def _classify_sources(markdown: str, page) -> tuple[list[str], str]:
    urls: list[str] = []
    in_sources = False
    translation = False
    description = str(page.meta.get("description") or "")
    if re.search(r"перевод", description, re.I):
        translation = True

    for line in markdown.splitlines():
        stripped = line.strip()
        if SKIP_SOURCE_RE.search(stripped):
            continue
        if SOURCES_HEADING_RE.match(stripped):
            in_sources = True
            continue
        if in_sources:
            if stripped.startswith("#") or stripped.startswith("</small>"):
                in_sources = False
                if stripped.startswith("</small>"):
                    continue
            elif stripped and not (
                stripped.startswith("-")
                or stripped.startswith("<")
                or re.match(r"^\d+\.", stripped)
                or "http" in stripped
            ):
                in_sources = False
            else:
                if TRANSLATION_HINT_RE.search(stripped):
                    translation = True
                urls.extend(_extract_urls(stripped))
                continue
        if SOURCE_LINE_RE.search(stripped) or TRANSLATION_HINT_RE.search(stripped):
            extracted = _extract_urls(stripped)
            if extracted:
                translation = True
                urls.extend(extracted)

    # Preserve order and drop duplicates collected from both passes.
    ordered = []
    seen = set()
    for url in urls:
        if url not in seen:
            seen.add(url)
            ordered.append(url)

    if translation and ordered:
        return ordered, "translation"
    if ordered:
        return ordered, "sources"
    return [], "original"


def _source_note(page, sources: list[str], kind: str) -> str | None:
    if kind == "original" or not sources:
        return None
    date = _meta_date(page)
    date_bit = f" Дата публикации: {date}." if date else ""
    links = ", ".join(f"[{url}]({url})" for url in sources[:3])
    extra = " Остальные источники указаны в конце страницы." if len(sources) > 3 else ""
    if kind == "translation":
        if len(sources) == 1:
            return f"Перевод Юрия Бондаренко. Оригинал: {links}.{date_bit}"
        return (
            f"Перевод Юрия Бондаренко. Источники: {links}.{extra}{date_bit}"
        )
    return (
        f"Материал подготовлен Юрием Бондаренко. Источники: {links}.{extra}{date_bit}"
    )


def _insert_note(markdown: str, note: str) -> str:
    head = markdown[:1800]
    if "Перевод Юрия Бондаренко" in head or "Материал подготовлен Юрием Бондаренко" in head:
        return markdown
    block = f"\n\n{note}\n"
    more = MORE_RE.search(markdown)
    if more:
        return markdown[: more.end()] + block + markdown[more.end() :]
    heading = H1_RE.search(markdown)
    if heading:
        return markdown[: heading.end()] + block + markdown[heading.end() :]
    return note + "\n\n" + markdown


def _category_slug(page_url: str) -> str | None:
    match = re.fullmatch(r"docs/([^/]+)/(?:page/\d+/)?", page_url)
    if not match:
        return None
    return unquote(match.group(1))


def _pagination_number(page_url: str) -> int | None:
    match = re.search(r"(?:^|/)page/(\d+)/$", page_url)
    return int(match.group(1)) if match else None


def _apply_page_meta(page) -> None:
    page_url = _page_url(page)
    page_no = _pagination_number(page_url)
    category = _category_slug(page_url)

    if page_url in ("",):
        page.meta["description"] = (
            "Software Engineer с 20-летним стажем, специализация на экосистеме React. "
            "Блог, документация, менторство, ссылки на GitHub и LinkedIn, резюме."
        )
    elif page_url == "cv/":
        page.meta["title"] = "Резюме"
        page.meta["description"] = (
            "Резюме Юрия Бондаренко: Software Engineer, React и TypeScript, "
            "опыт в Lesta Games и Wargaming."
        )
    elif page_no and not category:
        page.meta["title"] = f"Переводы, страница {page_no}"
        page.meta["description"] = (
            f"Страница {page_no} списка переводов и заметок Юрия Бондаренко."
        )
    elif category and page_no:
        title = CATEGORY_TITLES.get(category, category)
        page.meta["title"] = f"{title}, страница {page_no}"
        base = CATEGORY_DESCRIPTIONS.get(category, f"Материалы раздела {title}.")
        page.meta["description"] = f"{base} Страница {page_no}."
    elif category and page_url == f"docs/{quote(category)}/" or (
        category and unquote(page_url) == f"docs/{category}/"
    ):
        title = CATEGORY_TITLES.get(category, category)
        page.meta["description"] = CATEGORY_DESCRIPTIONS.get(
            category, f"Материалы раздела {title}."
        )

    page.meta["author"] = PERSON_NAME


def _page_title(page, page_url: str) -> str:
    page_no = _pagination_number(page_url)
    category = _category_slug(page_url)
    if page_url == "":
        return PERSON_NAME
    if page_url == "cv/":
        return "Резюме Юрия Бондаренко"
    if page_no and not category:
        return f"Переводы, страница {page_no} — {PERSON_NAME}"
    if category and page_no:
        title = CATEGORY_TITLES.get(category, category)
        return f"{title}, страница {page_no} — {PERSON_NAME}"
    if category and not _is_post(page):
        title = CATEGORY_TITLES.get(category, page.title or category)
        return f"{title} — {PERSON_NAME}"
    title = page.meta.get("title") or page.title or PERSON_NAME
    title = re.sub(r"<[^>]+>", "", str(title))
    if title == PERSON_NAME:
        return PERSON_NAME
    return f"{title} — {PERSON_NAME}"


def _page_record(page, config) -> dict[str, Any]:
    page_url = _page_url(page)
    src = _src_uri(page)
    kind = "page"
    if page_url == "":
        kind = "home"
    elif page_url == "cv/":
        kind = "cv"
    elif _is_post(page):
        kind = "post"
    elif _pagination_number(page_url):
        kind = "pagination"
    elif _category_slug(page_url):
        kind = "category"

    sources = list(page.meta.get("ai_sources") or [])
    source_kind = page.meta.get("ai_kind") or "original"
    if kind == "post" and not sources and src in _state["markdown"]:
        sources, source_kind = _classify_sources(_state["markdown"][src], page)

    published = _meta_date(page)
    modified = None
    if kind == "post" and src:
        modified = _git_date(str(Path("docs") / Path(src).parent))
    elif kind == "home":
        modified = _latest(
            [_git_date("docs/index.md")]
            + [
                _git_date(str(Path("docs") / Path(item).parent))
                for item in _state["markdown"]
                if item.startswith("posts/")
            ]
        )
    elif kind == "cv":
        modified = _git_date("docs/cv")
    elif kind in ("category", "pagination"):
        folder = _category_folder(_category_slug(page_url))
        modified = _latest(
            [
                _git_date(str(Path("docs") / Path(item).parent))
                for item in _state["markdown"]
                if item.startswith("posts/")
                and (folder is None or _post_category_dir(item) == folder)
            ]
        )
    if not modified:
        if kind == "post":
            modified = published
        elif kind == "home" or (kind == "pagination" and not _category_slug(page_url)):
            modified = _latest(_post_front_matter_dates())
        elif kind in ("category", "pagination"):
            modified = _latest(
                _post_front_matter_dates(_category_folder(_category_slug(page_url)))
            )
        else:
            modified = published

    canonical = page.canonical_url or _abs_url(page_url)
    description = page.meta.get("description") or config.site_description
    return {
        "url": page_url,
        "canonical": canonical,
        "title": _page_title(page, page_url),
        "heading": re.sub(r"<[^>]+>", "", str(page.title or "")),
        "description": description,
        "kind": kind,
        "src": src,
        "date": published,
        "modified": modified,
        "sources": sources,
        "source_kind": source_kind,
        "markdown_url": canonical.rstrip("/") + "/index.md" if canonical.endswith("/") else canonical + ".md",
        "category": _category_slug(page_url),
    }


def _post_category_dir(src: str) -> str:
    # posts/ai/slug/index.md -> ai
    parts = Path(src).parts
    return parts[1] if len(parts) > 2 else ""


def _person_node() -> dict[str, Any]:
    return {
        "@type": "Person",
        "@id": PERSON_ID,
        "name": PERSON_NAME,
        "url": SITE_URL,
        "email": EMAIL,
        "jobTitle": "Software Engineer",
        "sameAs": SAME_AS,
    }


def _website_node() -> dict[str, Any]:
    return {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        "url": SITE_URL,
        "name": PERSON_NAME,
        "inLanguage": "ru",
        "publisher": {"@id": PERSON_ID},
        "author": {"@id": PERSON_ID},
    }


def _json_ld(record: dict[str, Any], image: str | None) -> dict[str, Any]:
    graph: list[dict[str, Any]] = [_person_node(), _website_node()]
    if record["kind"] in ("home", "cv"):
        graph.append(
            {
                "@type": "ProfilePage",
                "@id": record["canonical"] + "#profile",
                "url": record["canonical"],
                "name": record["title"],
                "inLanguage": "ru",
                "isPartOf": {"@id": WEBSITE_ID},
                "mainEntity": {"@id": PERSON_ID},
                "about": {"@id": PERSON_ID},
            }
        )
    elif record["kind"] == "post":
        posting: dict[str, Any] = {
            "@type": "BlogPosting",
            "@id": record["canonical"] + "#article",
            "headline": record["heading"] or record["title"],
            "description": record["description"],
            "inLanguage": "ru",
            "url": record["canonical"],
            "mainEntityOfPage": record["canonical"],
            "author": {"@id": PERSON_ID},
            "publisher": {"@id": PERSON_ID},
            "isPartOf": {"@id": WEBSITE_ID},
        }
        if record.get("date"):
            posting["datePublished"] = record["date"]
        if record.get("modified"):
            posting["dateModified"] = record["modified"]
        if image:
            posting["image"] = image
        if record["source_kind"] == "translation" and record["sources"]:
            posting["translator"] = {"@id": PERSON_ID}
            posting["isBasedOn"] = (
                record["sources"][0] if len(record["sources"]) == 1 else record["sources"]
            )
            posting["translationOfWork"] = {
                "@type": "CreativeWork",
                "url": record["sources"][0],
            }
        elif record["sources"]:
            posting["citation"] = record["sources"]
        graph.append(posting)
    return {"@context": "https://schema.org", "@graph": graph}


def _replace_meta(output: str, attr: str, key: str, value: str) -> str:
    pattern = re.compile(
        rf'<meta\s+[^>]*{attr}="{re.escape(key)}"[^>]*>',
        re.I,
    )
    tag = f'<meta {attr}="{html.escape(key, quote=True)}" content="{html.escape(value, quote=True)}">'
    if pattern.search(output):
        return pattern.sub(tag, output, count=1)
    return output


def _rewrite_html(output: str, page, record: dict[str, Any]) -> str:
    title = record["title"]
    description = record["description"] or ""
    output = re.sub(
        r"<title>.*?</title>",
        f"<title>{html.escape(title)}</title>",
        output,
        count=1,
        flags=re.S,
    )
    output = _replace_meta(output, "name", "description", description)
    output = _replace_meta(output, "name", "author", PERSON_NAME)
    output = _replace_meta(output, "property", "og:title", title)
    output = _replace_meta(output, "property", "og:description", description)
    output = _replace_meta(output, "property", "twitter:title", title)
    output = _replace_meta(output, "property", "twitter:description", description)
    if record["kind"] == "post":
        output = _replace_meta(output, "property", "og:type", "article")

    image_match = re.search(
        r'<meta\s+[^>]*property="og:image"[^>]*content="([^"]+)"',
        output,
    ) or re.search(
        r'<meta\s+[^>]*content="([^"]+)"[^>]*property="og:image"',
        output,
    )
    image = image_match.group(1) if image_match else None

    links = [
        f'<link rel="alternate" type="text/markdown" href="{html.escape(record["markdown_url"], quote=True)}">',
        '<link rel="alternate" type="application/rss+xml" title="Переводы Юрия Бондаренко" href="https://bnd.by/feed.xml">',
        '<link rel="describedby" href="https://bnd.by/llms.txt">',
        '<script src="/webmcp.js"></script>',
    ]
    if record["kind"] == "post" and record.get("date"):
        links.append(
            f'<meta property="article:published_time" content="{html.escape(record["date"], quote=True)}">'
        )
    if record["kind"] == "post" and record.get("modified"):
        links.append(
            f'<meta property="article:modified_time" content="{html.escape(record["modified"], quote=True)}">'
        )

    payload = json.dumps(_json_ld(record, image), ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("<", "\\u003c")
    links.append(f'<script type="application/ld+json">{payload}</script>')
    injection = "".join(links)
    if "</head>" in output:
        output = output.replace("</head>", injection + "</head>", 1)
    return output


def _strip_front_matter(text: str) -> str:
    return FRONT_MATTER_RE.sub("", text, count=1)


def _read_source_markdown(src: str) -> str:
    if src in _state["markdown"]:
        return _state["markdown"][src]
    root = _state["root"]
    path = root / "docs" / src
    if path.is_file():
        return _strip_front_matter(path.read_text(encoding="utf-8"))
    return ""


def _write_markdown_copies(site_dir: Path, pages: list[dict[str, Any]], posts: list[dict[str, Any]]) -> None:
    posts_by_category: dict[str, list[dict[str, Any]]] = {}
    for post in posts:
        src = post.get("src") or ""
        category = _post_category_dir(src)
        posts_by_category.setdefault(category, []).append(post)

    for record in pages:
        target = site_dir / (unquote(record["url"]) + "index.md" if record["url"] else "index.md")
        target.parent.mkdir(parents=True, exist_ok=True)
        body = ""
        if record["kind"] in ("post", "home", "cv") and record.get("src"):
            body = _read_source_markdown(record["src"]).strip()
        elif record["kind"] == "category":
            body = _category_markdown(record, posts_by_category)
        elif record["kind"] == "pagination":
            body = (
                f"# {record['title']}\n\n"
                f"{record['description']}\n\n"
                f"Каноническая HTML-страница: {record['canonical']}\n"
            )
        else:
            body = f"# {record['heading'] or record['title']}\n\n{record['description']}\n"

        header = [
            f"# {record['heading'] or record['title']}" if not body.startswith("# ") else None,
            f"URL: {record['canonical']}",
            f"Описание: {record['description']}" if record.get("description") else None,
        ]
        # Keep the source H1 when the body already starts with it.
        prefix_lines = [line for line in header[1:] if line]
        if body.startswith("# "):
            text = body.splitlines()
            # Insert discovery header after the H1.
            insert_at = 1
            block = "\n".join(["", *prefix_lines, ""])
            text.insert(insert_at, block)
            content = "\n".join(text).strip() + "\n"
        else:
            content = "\n".join([line for line in header if line] + ["", body]).strip() + "\n"
        target.write_text(content, encoding="utf-8")


def _category_markdown(record: dict[str, Any], posts_by_category: dict[str, list[dict[str, Any]]]) -> str:
    category = record.get("category") or ""
    # Category directory names follow post folders, except quantum which is stored as quantum.
    folder = "quantum" if category == "квант" else category
    items = posts_by_category.get(folder, [])
    lines = [f"# {CATEGORY_TITLES.get(category, category)}", "", record["description"], ""]
    for post in items:
        lines.append(f"- [{post['heading'] or post['title']}]({post['markdown_url']}): {post['description']}")
    return "\n".join(lines) + "\n"


def _write_llms(site_dir: Path, pages: list[dict[str, Any]], posts: list[dict[str, Any]]) -> None:
    home = next((page for page in pages if page["kind"] == "home"), None)
    cv = next((page for page in pages if page["kind"] == "cv"), None)
    lines = [
        f"# {PERSON_NAME}",
        "",
        "> Software Engineer с 20-летним стажем, специализация на экосистеме React. "
        "На сайте — резюме и переводы материалов о веб-разработке.",
        "",
        "Сайт открыт для поисковых и обучающих обходчиков. "
        "Для каждой основной страницы есть markdown-копия.",
        "",
        f"- [Главная]({_markdown_href('')})",
    ]
    if cv:
        lines.append(f"- [Резюме]({cv['markdown_url']})")
    lines.extend(
        [
            f"- [HTML-версия сайта]({SITE_URL})",
            "- [RSS](https://bnd.by/feed.xml)",
            "- [Полный текст](https://bnd.by/llms-full.txt)",
            "",
        ]
    )

    grouped: dict[str, list[dict[str, Any]]] = {}
    for post in posts:
        folder = _post_category_dir(post.get("src") or "")
        grouped.setdefault(folder, []).append(post)

    order = ["ai", "js", "react", "css", "pwa", "tools", "quantum"]
    labels = {
        "ai": "AI",
        "js": "JS",
        "react": "React",
        "css": "CSS",
        "pwa": "PWA",
        "tools": "Tools",
        "quantum": "Квант",
    }
    for folder in order:
        items = grouped.get(folder) or []
        if not items:
            continue
        lines.append(f"## {labels.get(folder, folder)}")
        lines.append("")
        for post in items:
            detail = post["description"] or ""
            if post["source_kind"] == "translation" and post["sources"]:
                detail = (detail + " " if detail else "") + f"Перевод. Оригинал: {post['sources'][0]}"
            elif post["sources"]:
                detail = (detail + " " if detail else "") + f"Источники: {post['sources'][0]}"
            suffix = f": {detail}" if detail else ""
            lines.append(f"- [{post['heading'] or post['title']}]({post['markdown_url']}){suffix}")
        lines.append("")

    lines.extend(
        [
            "## Optional",
            "",
            "- [Sitemap](https://bnd.by/sitemap.xml)",
            "",
        ]
    )
    site_dir.joinpath("llms.txt").write_text("\n".join(lines), encoding="utf-8")

    full = [f"# {PERSON_NAME}", "", "Полные markdown-копии основных страниц bnd.by.", ""]
    for record in ([home] if home else []) + ([cv] if cv else []) + posts:
        if not record:
            continue
        path = site_dir / (unquote(record["url"]) + "index.md" if record["url"] else "index.md")
        if path.is_file():
            full.append(path.read_text(encoding="utf-8").strip())
            full.append("")
            full.append("---")
            full.append("")
    site_dir.joinpath("llms-full.txt").write_text("\n".join(full).strip() + "\n", encoding="utf-8")


def _catalog_category(record: dict[str, Any]) -> str | None:
    src = record.get("src") or ""
    if src.startswith("posts/"):
        folder = _post_category_dir(src)
        return folder or None
    category = record.get("category")
    if category == "квант":
        return "quantum"
    return category


def _write_webmcp_catalog(
    site_dir: Path, pages: list[dict[str, Any]], posts: list[dict[str, Any]]
) -> None:
    catalog_posts = []
    for post in posts:
        catalog_posts.append(
            {
                "title": post.get("heading") or post.get("title"),
                "url": post["canonical"],
                "markdown_url": post["markdown_url"],
                "description": post.get("description") or "",
                "category": _catalog_category(post),
                "date": post.get("date"),
                "modified": post.get("modified"),
            }
        )

    catalog_pages = []
    for page in pages:
        if page["kind"] not in ("home", "cv", "category", "post"):
            continue
        catalog_pages.append(
            {
                "title": page.get("heading") or page.get("title"),
                "url": page["canonical"],
                "markdown_url": page["markdown_url"],
                "description": page.get("description") or "",
                "kind": page["kind"],
                "category": _catalog_category(page),
            }
        )

    payload = {
        "site": SITE_URL,
        "profile": {
            **PROFILE,
            "contact": {
                "email": EMAIL,
                "phone": PHONE,
                "phone_tel": PHONE_TEL,
                "linkedin": "https://www.linkedin.com/in/bndby/",
                "github": "https://github.com/bndby",
                "getmentor": "https://getmentor.dev/mentor/iuriy-bondarenko-4234",
                "boosty": "https://boosty.to/bndby",
            },
        },
        "projects": PROJECTS,
        "pages": catalog_pages,
        "posts": catalog_posts,
    }
    site_dir.joinpath("webmcp-catalog.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def _write_feed(site_dir: Path, posts: list[dict[str, Any]]) -> None:
    now = format_datetime(datetime.now(timezone.utc))
    items = []
    for post in posts:
        pub = post.get("date") or post.get("modified")
        pub_date = ""
        if pub:
            dt = datetime.fromisoformat(pub).replace(tzinfo=timezone.utc)
            pub_date = format_datetime(dt)
        description = xml_escape(post.get("description") or "")
        items.append(
            "\n".join(
                [
                    "    <item>",
                    f"      <title>{xml_escape(post['heading'] or post['title'])}</title>",
                    f"      <link>{xml_escape(post['canonical'])}</link>",
                    f"      <guid>{xml_escape(post['canonical'])}</guid>",
                    f"      <description>{description}</description>",
                    f"      <pubDate>{pub_date}</pubDate>" if pub_date else "",
                    "    </item>",
                ]
            )
        )
    xml = "\n".join(
        [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<rss version="2.0">',
            "  <channel>",
            f"    <title>{xml_escape(PERSON_NAME)}</title>",
            f"    <link>{SITE_URL}</link>",
            "    <description>Переводы и заметки Юрия Бондаренко о веб-разработке.</description>",
            "    <language>ru</language>",
            f"    <lastBuildDate>{now}</lastBuildDate>",
            *items,
            "  </channel>",
            "</rss>",
            "",
        ]
    )
    site_dir.joinpath("feed.xml").write_text(xml, encoding="utf-8")


def _rewrite_sitemap(site_dir: Path, pages: list[dict[str, Any]]) -> None:
    by_canonical = {page["canonical"]: page for page in pages}
    urls = []
    for page in sorted(pages, key=lambda item: item["canonical"]):
        lastmod = page.get("modified") or page.get("date")
        block = ["  <url>", f"    <loc>{xml_escape(page['canonical'])}</loc>"]
        if lastmod:
            block.append(f"    <lastmod>{xml_escape(lastmod)}</lastmod>")
        block.append("  </url>")
        urls.append("\n".join(block))
    # Keep any sitemap URL that the theme emitted and we still recognize.
    sitemap_path = site_dir / "sitemap.xml"
    if sitemap_path.is_file():
        existing = re.findall(r"<loc>([^<]+)</loc>", sitemap_path.read_text(encoding="utf-8"))
        known = {page["canonical"] for page in pages}
        for loc in existing:
            if loc not in known and loc not in by_canonical:
                log.warning("Dropping sitemap URL without page record: %s", loc)
    xml = "\n".join(
        [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
            *urls,
            "</urlset>",
            "",
        ]
    )
    sitemap_path.write_text(xml, encoding="utf-8")


def _write_redirect(site_dir: Path) -> None:
    target = "https://bnd.by/docs/ai/prompt-api-polyfill/"
    directory = site_dir / "docs" / "ai" / "propmp-api-polyfill"
    directory.mkdir(parents=True, exist_ok=True)
    directory.joinpath("index.html").write_text(
        "\n".join(
            [
                "<!doctype html>",
                '<html lang="ru">',
                "<head>",
                '<meta charset="utf-8">',
                "<title>Страница переехала</title>",
                f'<link rel="canonical" href="{target}">',
                '<meta name="robots" content="noindex">',
                f'<meta http-equiv="refresh" content="0; url={target}">',
                "</head>",
                "<body>",
                f'<p>Страница переехала: <a href="{target}">{target}</a></p>',
                "</body>",
                "</html>",
                "",
            ]
        ),
        encoding="utf-8",
    )
