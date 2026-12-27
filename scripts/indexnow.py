#!/usr/bin/env python3
"""Submit sitemap URLs to IndexNow after a production deploy."""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KEY = "4563530cfc3b56fb352ed6ef0b8df67e"
HOST = "bnd.by"
KEY_URL = f"https://{HOST}/{KEY}.txt"
SITEMAP = ROOT / "site" / "sitemap.xml"
SUCCESS = {200, 202}
USER_AGENT = "bndby2-indexnow/1.0 (+https://bnd.by/)"
# api.indexnow.org is operated by Bing. Yandex and Seznam verify the same key
# independently, so a Bing 403 does not have to drop the whole notification.
ENDPOINTS = (
    "https://api.indexnow.org/indexnow",
    "https://yandex.com/indexnow",
    "https://search.seznam.cz/indexnow",
)
KEY_WAIT_SECONDS = 180
KEY_POLL_SECONDS = 5
RETRY_DELAYS = (0, 20, 40)


def sitemap_urls() -> list[str]:
    if not SITEMAP.is_file():
        raise SystemExit(f"Sitemap not found: {SITEMAP}")
    tree = ET.parse(SITEMAP)
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    urls = [node.text.strip() for node in tree.findall("sm:url/sm:loc", ns) if node.text]
    if not urls:
        raise SystemExit("Sitemap contains no URLs")
    return urls


def fetch(url: str) -> tuple[int, str]:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return response.status, response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode("utf-8", errors="replace")
    except urllib.error.URLError as error:
        return 0, str(error.reason)


def wait_for_key() -> None:
    deadline = time.monotonic() + KEY_WAIT_SECONDS
    last_status = 0
    last_body = ""
    while True:
        last_status, last_body = fetch(KEY_URL)
        if last_status == 200 and last_body.strip() == KEY:
            print(f"IndexNow key is live at {KEY_URL}")
            return
        if time.monotonic() >= deadline:
            preview = last_body.strip().replace("\n", " ")[:120]
            raise SystemExit(
                f"IndexNow key not available at {KEY_URL} "
                f"(status {last_status}: {preview or 'empty response'})"
            )
        print(
            f"Waiting for IndexNow key at {KEY_URL} "
            f"(status {last_status}), retrying in {KEY_POLL_SECONDS}s"
        )
        time.sleep(KEY_POLL_SECONDS)


def submit(endpoint: str, urls: list[str]) -> tuple[int, str]:
    payload = {
        "host": HOST,
        "key": KEY,
        "keyLocation": KEY_URL,
        "urlList": urls,
    }
    request = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            status = response.status
            body = response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as error:
        status = error.code
        body = error.read().decode("utf-8", errors="replace")
    except urllib.error.URLError as error:
        status = 0
        body = str(error.reason)
    print(f"{endpoint} status {status}: {body or 'empty response'}")
    return status, body


def notify(urls: list[str]) -> dict[str, int]:
    results: dict[str, int] = {}
    for delay in RETRY_DELAYS:
        pending = [endpoint for endpoint in ENDPOINTS if results.get(endpoint) not in SUCCESS]
        if not pending:
            break
        if delay:
            print(f"Retrying failed IndexNow endpoints in {delay}s")
            time.sleep(delay)
        for endpoint in pending:
            status, _body = submit(endpoint, urls)
            results[endpoint] = status
    return results


def main() -> int:
    urls = sitemap_urls()
    wait_for_key()
    results = notify(urls)
    accepted = [endpoint for endpoint, status in results.items() if status in SUCCESS]
    rejected = [endpoint for endpoint, status in results.items() if status not in SUCCESS]
    if accepted:
        print(f"Submitted {len(urls)} URLs to {len(accepted)} endpoint(s)")
        if rejected:
            print("IndexNow warning: no acceptance from " + ", ".join(rejected))
        return 0
    print("IndexNow failed: no endpoint accepted the URL list")
    return 1


if __name__ == "__main__":
    sys.exit(main())
