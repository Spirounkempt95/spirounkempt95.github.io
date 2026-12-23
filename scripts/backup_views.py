"""Read Gmeek's public post index and snapshot its Abacus counters. Standard library only."""

import html
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

SITE = "duhaitao784-cmyk.github.io"
ZONE = timezone(timedelta(hours=8))
BACKUP = Path("views.json")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


client = build_opener(NoRedirect)


def valid_count(value):
    return type(value) is int and value >= 0


def read_counter(key):
    # /get never increments a counter. Only a documented missing key implies zero.
    req = Request(f"https://abacus.jasoncameron.dev/get/{SITE}/{key}",
                  headers={"Accept": "application/json", "Cache-Control": "no-cache",
                           "User-Agent": f"{SITE}/view-backup"})
    for attempt in range(3):
        try:
            with client.open(req, timeout=12) as response:
                value = json.load(response)["value"]
                if not valid_count(value):
                    raise ValueError("invalid counter")
                return value
        except HTTPError as exc:
            if exc.code == 404 and json.load(exc).get("error") == "Key not found":
                return 0
            if attempt == 2 or (exc.code < 500 and exc.code != 429):
                raise
            time.sleep(11 if exc.code == 429 else 2 ** (attempt + 1))
        except (OSError, ValueError, KeyError):
            if attempt == 2:
                raise
            time.sleep(2 ** (attempt + 1))


def collect(feed, previous, now):
    records = dict(previous)
    active = set()
    failures = 0
    for number, post in feed.items():
        if number == "labelColorDict":
            continue
        match = re.fullmatch(r"P([1-9][0-9]*)", number)
        if not match or post["postUrl"] != f"post/{match[1]}.html":
            raise ValueError("Unexpected post index format")
        key = "post-" + match[1]
        if active:
            time.sleep(0.5)  # leave headroom for the provider's per-IP limit
        active.add(key)
        old = previous.get(key, {})
        row = dict(old, title=post["postTitle"], path=post["postUrl"], active=True)
        try:
            value = read_counter(key)
        except (OSError, ValueError, TypeError, AttributeError, KeyError) as exc:
            failures += 1
            print(f"::warning::{key} could not be read ({type(exc).__name__}); preserving previous data")
            row["status"] = "unavailable"
        else:
            row.update(observed=value, observed_at=now)
            if value < old.get("views", 0):
                row["status"] = "decreased"
                print(f"::warning::{key} decreased; keeping last high count and recording the lower reading separately")
            else:
                row.update(views=value, saved_at=now, status="ok")
        records[key] = row

    if not active or failures == len(active):
        raise RuntimeError("No valid readings. The previous snapshot is unchanged.")
    for key in records.keys() - active:
        records[key] = dict(records[key], active=False)
    return records, failures


def report(snapshot):
    lines = [
        "# 文章浏览量备份", "",
        f"备份时间（北京时间） {snapshot['checked_at'].replace('T', ' ')[:19]}", "",
        "| 文章 | 保留的浏览量 | 最近一次读数 | 状态 |",
        "| --- | ---: | ---: | --- |",
    ]
    states = {"ok": "正常", "decreased": "读数下降，保留历史高值", "unavailable": "本次读取失败"}
    for row in snapshot["posts"].values():
        title = html.escape(" ".join(row["title"].split())).replace("|", "&#124;")
        title = title.replace("[", "&#91;").replace("]", "&#93;")
        name = f"[{title}](https://{SITE}/{row['path']})" if row["active"] else title
        status = states[row["status"]] if row["active"] else "已移出文章列表"
        lines.append(f"| {name} | {row.get('views', '—')} | {row.get('observed', '—')} | {status} |")
    lines.extend([
        "", "## 如何使用", "",
        "- 每天北京时间 03:17 计划备份。打开 GitHub Actions 的 Back up article views 可手动运行。",
        "- [views.json](views.json) 按文章编号保存累计浏览量。查看该文件的 History 可以取回以前的版本。",
        "- 如果计数服务重置或迁移，按 post-编号匹配文章，使用对应版本的 views 作为恢复基准。",
        "- 备份只读取数字，不会增加浏览量，也不会自动修改线上计数。请勿将不同日期的累计值相加。", "",
    ])
    return "\n".join(lines)


def main():
    feed = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    previous = {}
    if BACKUP.exists():
        last = json.loads(BACKUP.read_text(encoding="utf-8"))
        previous = last["posts"]
        if last["site"] != SITE or last["schema"] != 1 or not previous:
            raise ValueError("Unexpected backup format")
        for row in previous.values():
            if "views" in row and not valid_count(row["views"]):
                raise ValueError("Invalid saved count")
    now = datetime.now(ZONE).isoformat(timespec="seconds")
    posts, failures = collect(feed, previous, now)
    snapshot = {"schema": 1, "site": SITE, "checked_at": now, "posts": posts}
    summary = report(snapshot)
    BACKUP.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    Path("README.md").write_text(summary, encoding="utf-8")
    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as output:
            output.write(summary)
    print(f"Snapshot ready. {len(posts)} saved entries, {failures} unavailable.")


if __name__ == "__main__":
    main()
