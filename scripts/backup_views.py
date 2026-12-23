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


def validate_snapshot(last):
    if last["site"] != SITE or last["schema"] not in (1, 2) or not last["posts"]:
        raise ValueError("Unexpected backup format")
    for row in last["posts"].values():
        # v1 'observed' can contain a rejected lower reading. Trust only 'views'.
        offset, total = row.get("offset", 0), row.get("views", 0)
        if (not valid_count(total) or not valid_count(offset) or offset > total
                or not valid_count(row.get("reset_count", 0))):
            raise ValueError("Invalid counter history")
    return last["posts"]


def collect(feed, previous, now):
    records = dict(previous)
    active = set()
    for number, post in feed.items():
        if number == "labelColorDict":
            continue
        match = re.fullmatch(r"P([1-9][0-9]*)", number)
        if not match or post["postUrl"] != f"post/{match[1]}.html":
            raise ValueError("Unexpected post index format")
        key = "post-" + match[1]
        active.add(key)
        row = dict(previous.get(key, {}), title=post["postTitle"], path=post["postUrl"], active=True)
        row.setdefault("offset", 0)
        row.setdefault("reset_count", 0)
        records[key] = row

    # Make two extra passes only for drops. Batch the waits even for a site-wide reset.
    pending = [key for key in records if key in active]
    failures = 0
    for attempt in range(3):
        if not pending:
            break
        if attempt:
            time.sleep(20)
        checking, pending = pending, []
        for i, key in enumerate(checking):
            if i:
                time.sleep(0.5)  # pace requests within each pass
            row = records[key]
            try:
                value = read_counter(key)
            except (OSError, ValueError, TypeError, AttributeError, KeyError) as exc:
                failures += 1
                print(f"::warning::{key} unavailable ({type(exc).__name__}), keeping its last total")
                row["status"] = "unavailable"
                continue

            prior = row.get("observed")
            row.update(observed=value, observed_at=now)
            total = row.get("views", 0)
            # Compare against the accepted raw count, never the cumulative total.
            accepted = total - row["offset"]
            if value < accepted:
                row["status"] = "pending"
                if attempt and value < prior:
                    continue  # inconsistent samples, try again at the next backup
                if attempt < 2:
                    pending.append(key)
                    continue
                # Three consecutive low, non-decreasing samples. Move the base once.
                row.update(offset=total, reset_count=row["reset_count"] + 1, last_reset_at=now)
                print(f"Confirmed reset for {key}, carrying over {total} views.")
            row.update(views=row["offset"] + value, saved_at=now, status="ok")

    if not active or failures == len(active):
        raise RuntimeError("No reliable readings. The previous snapshot is unchanged.")
    for key in records.keys() - active:
        records[key] = dict(records[key], active=False)
    return records, failures


def report(snapshot):
    lines = [
        "# 文章浏览量备份", "",
        f"备份时间（北京时间） {snapshot['checked_at'].replace('T', ' ')[:19]}", "",
        "| 文章 | 累计浏览量 | 历史基数 | 最近一次原始读数 | 已确认重置次数 | 状态 |",
        "| --- | ---: | ---: | ---: | ---: | --- |",
    ]
    states = {"ok": "正常", "pending": "下降待确认，保留累计值", "unavailable": "读取失败，保留累计值"}
    for row in snapshot["posts"].values():
        title = html.escape(" ".join(row["title"].split())).replace("|", "&#124;")
        title = title.replace("[", "&#91;").replace("]", "&#93;")
        name = f"[{title}](https://{SITE}/{row['path']})" if row["active"] else title
        status = states[row["status"]] if row["active"] else "已移出文章列表"
        lines.append(f"| {name} | {row.get('views', '—')} | {row.get('offset', 0)} | "
                     f"{row.get('observed', '—')} | {row.get('reset_count', 0)} | {status} |")
    lines.extend([
        "", "## 如何使用", "",
        "- 每天北京时间 03:17 计划备份。打开 GitHub Actions 的 Back up article views 可手动运行。",
        "- [views.json](views.json) 按文章编号保存累计浏览量。查看该文件的 History 可以取回以前的版本。",
        "- 当 Abacus 读数比上次确认的原始值低时，脚本会间隔 20 秒复查两次。连续三次都偏低且期间没有再次下降，才按重置处理。",
        "- 确认重置后，历史基数 offset 更新为上次已保存的累计值。博客用历史基数加上本轮读数，读数异常时保留已备份的累计值。",
        "- 例如已备份 100 次，清零后新增 3 次，累计为 103 次。重复备份不会重复相加，脚本也不会写入 Abacus。",
        "- 只能恢复到最后一次有效备份。两次检查之间发生过清零且读数已追平旧值时无法识别，持续偏低的异常读数也可能被误判。", "",
    ])
    return "\n".join(lines)


def main():
    feed = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    previous = {}
    if BACKUP.exists():
        previous = validate_snapshot(json.loads(BACKUP.read_text(encoding="utf-8")))
    now = datetime.now(ZONE).isoformat(timespec="seconds")
    posts, failures = collect(feed, previous, now)
    snapshot = {"schema": 2, "site": SITE, "checked_at": now, "posts": posts}
    summary = report(snapshot)
    BACKUP.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    Path("README.md").write_text(summary, encoding="utf-8")
    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as output:
            output.write(summary)
    print(f"Snapshot ready. {len(posts)} saved entries, {failures} unavailable.")


if __name__ == "__main__":
    main()

