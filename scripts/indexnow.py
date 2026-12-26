#!/usr/bin/env python3
"""Submit sitemap URLs to IndexNow after a production deploy."""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KEY = "4563530cfc3b56fb352ed6ef0b8df67e"
HOST = "bnd.by"
ENDPOINT = "https://api.indexnow.org/indexnow"
SITEMAP = ROOT / "site" / "sitemap.xml"


def sitemap_urls() -> list[str]:
    if not SITEMAP.is_file():
        raise SystemExit(f"Sitemap not found: {SITEMAP}")
    tree = ET.parse(SITEMAP)
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    urls = [node.text.strip() for node in tree.findall("sm:url/sm:loc", ns) if node.text]
    if not urls:
        raise SystemExit("Sitemap contains no URLs")
    return urls


def submit(urls: list[str]) -> int:
    payload = {
        "host": HOST,
        "key": KEY,
        "keyLocation": f"https://{HOST}/{KEY}.txt",
        "urlList": urls,
    }
    request = urllib.request.Request(
        ENDPOINT,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            status = response.status
            body = response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as error:
        status = error.code
        body = error.read().decode("utf-8", errors="replace")
    print(f"IndexNow status {status}: {body or 'empty response'}")
    return status


def main() -> int:
    urls = sitemap_urls()
    status = submit(urls)
    if status in (200, 202):
        print(f"Submitted {len(urls)} URLs")
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
