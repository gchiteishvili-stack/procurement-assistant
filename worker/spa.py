"""ოფიციალური სისტემიდან (tenders.procurement.gov.ge) ღია ტენდერების წამოღება.

ნაკადი:
1. ძებნა სტატუსით (10 = გამოცხადებულია, 20 = წინადადებების მიღება დაწყებულია),
   სიის ყველა გვერდი (4 ჩანაწერი გვერდზე) — ერთ სესიაში, თანმიმდევრობით.
2. ახალი ან შეცვლილი ჩანაწერებისთვის: დეტალები (app_main) და დოკუმენტაცია (app_docs),
   რამდენიმე პარალელური ნაკადით, მცირე პაუზებით.
3. ბაზაში არსებული ღია ტენდერები, რომლებიც სიიდან გაქრა — დეტალების ხელახლა წამოღება
   (ახალი სტატუსის დასაფიქსირებლად).
"""

from __future__ import annotations

import hashlib
import json
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation

import requests
from bs4 import BeautifulSoup

BASE = "https://tenders.procurement.gov.ge/public"
CONTROLLER = f"{BASE}/library/controller.php"
OPEN_STATUSES = (10, 20)
TBILISI = timezone(timedelta(hours=4))
USER_AGENT = "Mozilla/5.0 (compatible; procurement-assistant/0.2)"
PAUSE = 0.4  # წამი მოთხოვნებს შორის თითო ნაკადში
WORKERS = 3
TIMEOUT = 45


# ---------------------------------------------------------------- HTTP

def new_session() -> requests.Session:
    s = requests.Session()
    s.headers["User-Agent"] = USER_AGENT
    s.get(f"{BASE}/?lang=ge", timeout=TIMEOUT).raise_for_status()
    return s


def fetch(s: requests.Session, method: str, params: dict, retries: int = 3) -> str:
    for attempt in range(retries):
        try:
            if method == "POST":
                r = s.post(CONTROLLER, data=params, timeout=TIMEOUT)
            else:
                r = s.get(CONTROLLER, params=params, timeout=TIMEOUT)
            r.raise_for_status()
            r.encoding = "utf-8"
            time.sleep(PAUSE)
            return r.text
        except requests.RequestException:
            if attempt == retries - 1:
                raise
            time.sleep(3 * (attempt + 1))
    raise RuntimeError("unreachable")


_local = threading.local()


def thread_session() -> requests.Session:
    if not hasattr(_local, "s"):
        _local.s = new_session()
    return _local.s


# ---------------------------------------------------------------- პარსერები

def clean(text: str | None) -> str:
    return re.sub(r"\s+", " ", (text or "").replace("\xa0", " ")).strip()


def money(text: str | None) -> Decimal | None:
    m = re.search(r"-?[\d`'’ ,]*\d(?:\.\d+)?", (text or "").replace("\xa0", ""))
    if not m:
        return None
    try:
        return Decimal(re.sub(r"[`'’ ,]", "", m.group(0)))
    except InvalidOperation:
        return None


def dt(text: str | None) -> datetime | None:
    m = re.search(r"(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?", text or "")
    if not m:
        return None
    d, mo, y, h, mi = m.groups()
    return datetime(int(y), int(mo), int(d), int(h or 0), int(mi or 0), tzinfo=TBILISI)


def status_from_img(tag) -> int | None:
    img = tag.find("img", src=re.compile(r"stat\d+\.png")) if tag else None
    m = re.search(r"stat(\d+)\.png", img["src"]) if img else None
    return int(m.group(1)) if m else None


def split_procedure(text: str) -> tuple[str | None, str]:
    """„ელექტრონული ტენდერი აუქციონის გარეშე(NAT)“ → ("NAT", სრული სახელი)."""
    text = clean(text)
    m = re.search(r"\(([A-Z0-9]{2,5})\)", text)
    return (m.group(1) if m else None), text


def split_cpv(text: str) -> tuple[str | None, str | None]:
    m = re.match(r"\s*(\d{8})\s*-\s*(.*)", clean(text))
    return (m.group(1), m.group(2).strip()) if m else (None, clean(text) or None)


@dataclass
class ListItem:
    app_id: int
    status_code: int | None
    status_name: str
    procedure_code: str | None
    procedure_name: str
    reg_number: str | None
    published_at: datetime | None
    bids_deadline_at: datetime | None
    buyer_name: str | None
    cpv_code: str | None
    cpv_name: str | None
    estimated_value: Decimal | None
    list_hash: str = ""


def parse_list(html: str) -> tuple[list[ListItem], int]:
    soup = BeautifulSoup(html, "lxml")
    items = []
    for tr in soup.select("tr[id^=A]"):
        m = re.fullmatch(r"A(\d+)", tr.get("id", ""))
        if not m:
            continue
        fields = {}
        for p in tr.find_all("p"):
            t = clean(p.get_text(" "))
            if ":" in t:
                k, v = t.split(":", 1)
                fields[k.strip()] = v.strip()
        status = tr.find("p", class_="status")
        lbl = tr.find("p", class_="lbl")
        proc_code, proc_name = split_procedure(lbl.get_text(" ") if lbl else "")
        cpv_code, cpv_name = split_cpv(fields.get("შესყიდვის კატეგორია", ""))
        item = ListItem(
            app_id=int(m.group(1)),
            status_code=status_from_img(tr),
            status_name=clean(status.get_text(" ")) if status else "",
            procedure_code=proc_code,
            procedure_name=proc_name,
            reg_number=fields.get("განცხადების ნომერი"),
            published_at=dt(fields.get("შესყიდვის გამოცხადების თარიღი")),
            bids_deadline_at=dt(fields.get("წინადადებების მიღების ვადა")),
            buyer_name=fields.get("შემსყიდველი"),
            cpv_code=cpv_code,
            cpv_name=cpv_name,
            estimated_value=money(fields.get("შესყიდვის სავარაუდო ღირებულება")),
        )
        item.list_hash = hashlib.sha1(clean(tr.get_text(" ")).encode()).hexdigest()
        items.append(item)
    pages = 1
    m = re.search(r"plastpage\s*=\s*eval\('(\d+)'\)", html)
    if m:
        pages = int(m.group(1))
    return items, pages


MAIN_LABELS = {
    "შესყიდვის ტიპი": "procedure",
    "განცხადების ნომერი": "reg_number",
    "შესყიდვის სტატუსი": "status",
    "შემსყიდველი": "buyer",
    "შესყიდვის გამოცხადების თარიღი": "published_at",
    "წინადადებების მიღება იწყება": "bids_start_at",
    "წინადადებების მიღება მთავრდება": "bids_deadline_at",
    "შესყიდვის კატეგორია": "cpv",
    "მოწოდების ვადა": "delivery_term",
    "დამატებითი ინფორმაცია": "description",
    "შესყიდვის რაოდენობა ან მოცულობა": "quantity",
    "შეთავაზების ფასის კლების ბიჯი": "price_step",
    "გარანტიის ოდენობა": "guarantee_amount",
    "გარანტიის მოქმედების ვადა": "guarantee_days",
    "წინადადება წარმოდგენილი უნდა იყოს": "vat_note",
}


def parse_main(html: str) -> dict:
    soup = BeautifulSoup(html, "lxml")
    out: dict = {"cpv_codes": [], "main_fields": {}}
    rows = soup.select("#print_area table tr")
    pending_label = None
    for tr in rows:
        tds = tr.find_all("td", recursive=False)
        if len(tds) == 2:
            label, cell = clean(tds[0].get_text(" ")), tds[1]
            value = clean(cell.get_text(" "))
            out["main_fields"][label] = value
            pending_label = label
            key = MAIN_LABELS.get(label)
            if key == "procedure":
                out["procedure_code"], out["procedure_name"] = split_procedure(value)
                out["is_pricelist"] = "პრეისკურანტით" in value
            elif key == "status":
                out["status_code"], out["status_name"] = status_from_img(cell), value
            elif key == "buyer":
                a = cell.find("a", onclick=re.compile(r"ShowProfile"))
                m = re.search(r"ShowProfile\((\d+)\)", a["onclick"]) if a else None
                out["buyer_id"] = int(m.group(1)) if m else None
                out["buyer_name"] = value
            elif key in ("published_at", "bids_start_at", "bids_deadline_at"):
                out[key] = dt(value)
            elif key == "cpv":
                out["cpv_code"], out["cpv_name"] = split_cpv(value)
            elif key in ("price_step", "guarantee_amount"):
                out[key] = money(value)
            elif key == "guarantee_days":
                m = re.search(r"\d+", value)
                out[key] = int(m.group(0)) if m else None
            elif key:
                out[key] = value or None
            elif "ღირებულება" in label:
                if "სახელშეკრულებო" in label:
                    out["contract_value"] = money(value)
                else:
                    out["estimated_value"] = money(value)
                cur = re.search(r"\b([A-Z]{3})\b", value)
                if cur:
                    out["currency"] = cur.group(1)
        elif len(tds) == 1 and pending_label == "დამატებითი ინფორმაცია":
            out["description"] = clean(tds[0].get_text(" ")) or None
            out["main_fields"][pending_label] = out["description"] or ""
        elif len(tds) == 1 and pending_label == "კლასიფიკატორის კოდები":
            for li in tds[0].find_all("li"):
                code, name = split_cpv(li.get_text(" "))
                if code:
                    out["cpv_codes"].append({"code": code, "name": name})
            out["main_fields"][pending_label] = ", ".join(c["code"] for c in out["cpv_codes"])
    for li in soup.find_all("li"):
        t = clean(li.get_text(" "))
        if t.startswith("ბოლო შესწორება:"):
            out["last_modified"] = t.split(":", 1)[1].strip()
    return out


def parse_docs(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "lxml")
    sections = []
    for sec in soup.select("section.question"):
        q = sec.find("p", class_="q")
        a = sec.find("div", class_="a")
        title = clean(q.get_text(" ")) if q else ""
        text = ""
        if a:
            for junk in a.select(".hst-blk"):
                junk.decompose()
            text = "\n".join(clean(x) for x in a.get_text("\n").split("\n") if clean(x))
        files = []
        for link in sec.select(".answ-file a[href*='files.php']"):
            name = clean(link.get_text(" "))
            href = link["href"]
            files.append({"name": name, "url": f"{BASE}/{href.lstrip('/')}"})
        if title or text or files:
            sections.append({"title": title, "text": text, "files": files})
    return sections


def docs_to_text(sections: list[dict]) -> str:
    parts = []
    for s in sections:
        parts.append(s["title"])
        if s["text"]:
            parts.append(s["text"])
        for f in s["files"]:
            parts.append(f"[ფაილი: {f['name']}]")
        parts.append("")
    return "\n".join(parts).strip()


# ---------------------------------------------------------------- სინქრონიზაცია

@dataclass
class Stats:
    listed: int = 0
    new: int = 0
    changed: int = 0
    details: int = 0
    docs: int = 0
    closed_refreshed: int = 0
    errors: list[str] = field(default_factory=list)


def crawl_list(status: int) -> list[ListItem]:
    s = new_session()
    params = {"action": "search_app", "search": "start", "app_t": 0, "app_status": status,
              "app_date_type": 1, "app_currency": 2}
    items, pages = parse_list(fetch(s, "POST", params))
    for page in range(2, pages + 1):
        more, _ = parse_list(fetch(s, "GET", {"action": "search_app", "page": page}))
        items.extend(more)
    return items


def fetch_tender(app_id: int, with_docs: bool) -> tuple[dict, list[dict] | None]:
    s = thread_session()
    main = parse_main(fetch(s, "GET", {"action": "app_main", "app_id": app_id, "key": 0}))
    docs = None
    if with_docs:
        docs = parse_docs(fetch(s, "GET", {"action": "app_docs", "app_id": app_id, "key": 0}))
    return main, docs


UPSERT_LIST = """
INSERT INTO tenders (app_id, reg_number, procedure_code, procedure_name, status_code, status_name,
  buyer_name, published_at, bids_deadline_at, estimated_value, cpv_code, cpv_name, list_hash,
  last_seen_open_at, updated_at)
VALUES (%(app_id)s, %(reg_number)s, %(procedure_code)s, %(procedure_name)s, %(status_code)s,
  %(status_name)s, %(buyer_name)s, %(published_at)s, %(bids_deadline_at)s, %(estimated_value)s,
  %(cpv_code)s, %(cpv_name)s, %(list_hash)s, now(), now())
ON CONFLICT (app_id) DO UPDATE SET
  reg_number = EXCLUDED.reg_number, procedure_code = EXCLUDED.procedure_code,
  procedure_name = EXCLUDED.procedure_name, status_code = EXCLUDED.status_code,
  status_name = EXCLUDED.status_name, buyer_name = EXCLUDED.buyer_name,
  -- სიაში თარიღები დროის გარეშეა; დეტალებიდან მიღებულ ზუსტ დროს არ ვცვლით
  published_at = CASE WHEN tenders.details_fetched_at IS NULL
                      THEN EXCLUDED.published_at ELSE tenders.published_at END,
  bids_deadline_at = CASE WHEN tenders.details_fetched_at IS NULL
                          THEN EXCLUDED.bids_deadline_at ELSE tenders.bids_deadline_at END,
  cpv_code = EXCLUDED.cpv_code, cpv_name = EXCLUDED.cpv_name,
  estimated_value = COALESCE(tenders.estimated_value, EXCLUDED.estimated_value),
  list_hash = EXCLUDED.list_hash, last_seen_open_at = now(),
  updated_at = CASE WHEN tenders.list_hash IS DISTINCT FROM EXCLUDED.list_hash
                    THEN now() ELSE tenders.updated_at END
"""

DETAIL_COLUMNS = (
    "reg_number", "procedure_code", "procedure_name", "is_pricelist", "status_code", "status_name",
    "buyer_id", "buyer_name", "published_at", "bids_start_at", "bids_deadline_at",
    "estimated_value", "contract_value", "currency", "cpv_code", "cpv_name", "cpv_codes",
    "delivery_term", "description", "quantity", "price_step", "guarantee_amount",
    "guarantee_days", "vat_note", "last_modified", "main_fields",
)


def save_details(conn, app_id: int, main: dict, docs: list[dict] | None) -> None:
    values = {k: main.get(k) for k in DETAIL_COLUMNS if k in main}
    for k in ("cpv_codes", "main_fields"):
        if k in values:
            values[k] = json.dumps(values[k], ensure_ascii=False)
    sets = [f"{k} = %({k})s" for k in values]
    sets += ["details_fetched_at = now()", "updated_at = now()"]
    if docs is not None:
        values["docs"] = json.dumps(docs, ensure_ascii=False)
        values["docs_text"] = docs_to_text(docs)
        sets += ["docs = %(docs)s", "docs_text = %(docs_text)s", "docs_fetched_at = now()"]
    values["app_id"] = app_id
    conn.execute(f"UPDATE tenders SET {', '.join(sets)} WHERE app_id = %(app_id)s", values)


def sync_open_tenders(conn, limit_details: int | None = None, log=print) -> dict:
    stats = Stats()
    started = datetime.now(timezone.utc)

    # 1. სია
    listed: dict[int, ListItem] = {}
    for status in OPEN_STATUSES:
        items = crawl_list(status)
        log(f"[spa] სტატუსი {status}: {len(items)} ჩანაწერი")
        for it in items:
            listed[it.app_id] = it
    stats.listed = len(listed)

    known = {r[0]: (r[1], r[2]) for r in conn.execute(
        "SELECT app_id, list_hash, details_fetched_at FROM tenders WHERE app_id = ANY(%s)",
        (list(listed),)).fetchall()}

    todo: list[tuple[int, bool]] = []  # (app_id, docs-იც?)
    for app_id, it in listed.items():
        prev = known.get(app_id)
        conn.execute(UPSERT_LIST, it.__dict__)
        if prev is None:
            stats.new += 1
            todo.append((app_id, True))
        elif prev[0] != it.list_hash or prev[1] is None:
            stats.changed += 1
            todo.append((app_id, True))
    conn.commit()

    # 3. ადრე ღია ტენდერები, რომლებიც სიაში აღარ არის — სტატუსის განახლება
    gone = [r[0] for r in conn.execute(
        """SELECT app_id FROM tenders
           WHERE status_code = ANY(%s) AND (last_seen_open_at IS NULL OR last_seen_open_at < %s)""",
        (list(OPEN_STATUSES), started)).fetchall()]
    todo += [(a, False) for a in gone]
    stats.closed_refreshed = len(gone)

    if limit_details is not None:
        todo = todo[:limit_details]

    # 2. დეტალები და დოკუმენტაცია პარალელურად; ჩაწერა მთავარ ნაკადში
    def job(arg):
        app_id, with_docs = arg
        try:
            return app_id, fetch_tender(app_id, with_docs), None
        except Exception as exc:  # noqa: BLE001
            return app_id, None, f"{app_id}: {exc}"

    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        for n, (app_id, res, err) in enumerate(pool.map(job, todo), 1):
            if err:
                stats.errors.append(err)
                continue
            main, docs = res
            save_details(conn, app_id, main, docs)
            stats.details += 1
            stats.docs += docs is not None
            if n % 50 == 0:
                conn.commit()
                log(f"[spa] დეტალები: {n}/{len(todo)}")
    conn.commit()

    result = {k: v for k, v in stats.__dict__.items() if k != "errors"}
    result["errors"] = len(stats.errors)
    result["error_samples"] = stats.errors[:5]
    return result
