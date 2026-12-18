"""Tendermonitor.ge-ს სრული ბაზის (main_all.zip) იმპორტი ანალიტიკისთვის.

ფაილი ~150 MB zip, შიგნით xlsx ერთი ფურცლით (~1.5 GB XML, inline სტრიქონები).
ვკითხულობთ სტრიმინგით (lxml.iterparse), მეხსიერებაში არ ვტვირთავთ.
ჩაწერა: დროებით ცხრილში COPY-ით, შემდეგ tm_tenders-ში upsert (ერთ ტრანზაქციაში).
"""

from __future__ import annotations

import os
import re
import tempfile
import zipfile
from datetime import date
from decimal import Decimal, InvalidOperation

import requests
from lxml import etree

URL = "https://www.tendermonitor.ge/uploads/archives/main_all.zip"
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

# სათაური xlsx-ში → სვეტი ბაზაში
COLUMNS = {
    "ID": "tm_id",
    "რეგისტრაციის კოდი": "reg_number",
    "შემსყიდველი": "buyer_name",
    "შემსყიდველის კოდი": "buyer_code",
    "მთავარი Cpv": "cpv_main",
    "Cpvs": "cpvs",
    "ტიპი": "procedure_name",
    "სტატუსი": "status_name",
    "გამოცხადების დრო": "published_on",
    "ბიდინგის დაწყების დრო": "bids_start_on",
    "ბიდინგის დამთავრების დრო": "bids_deadline_on",
    "ბიდერების რაოდენობა": "bidders_count",
    "სავარაუდო ღირებულება": "estimated_value",
    "ყველაზე მცირე ბიდი": "lowest_bid",
    "წინადადება წარმოდგენილი უნდა იყოს": "vat_note",
    "დამატებითი ინფორმაცია": "description",
    "მოწოდების ვადა": "delivery_term",
    "ბიდერები": "bidders",
    "საწყისი ღირებულება": "initial_value",
    "საბოლოო ღირებულება": "final_value",
    "ვალუტა": "currency",
    "მიმწოდებლის სახელი": "supplier_name",
    "მიმწოდებლის Id": "supplier_code",
    "მიმწოდებლის ქვეყანა": "supplier_country",
}

DB_COLUMNS = [
    "tm_id", "reg_number", "procedure_code", "procedure_name", "status_name", "buyer_name",
    "buyer_code", "cpv_code", "cpv_name", "cpvs", "published_on", "bids_start_on",
    "bids_deadline_on", "bidders_count", "estimated_value", "lowest_bid", "initial_value",
    "final_value", "currency", "vat_note", "delivery_term", "description", "bidders",
    "supplier_name", "supplier_code", "supplier_country", "is_outlier",
]

DESCRIPTION_MAX = 600


def col_index(ref: str) -> int:
    letters = re.match(r"[A-Z]+", ref).group(0)
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n - 1


def iter_rows(xlsx_path: str):
    """აბრუნებს თითო სტრიქონს სიად (სვეტის ინდექსის მიხედვით)."""
    with zipfile.ZipFile(xlsx_path) as zf, zf.open("xl/worksheets/sheet1.xml") as fh:
        for _, row in etree.iterparse(fh, events=("end",), tag=f"{NS}row", huge_tree=True):
            values: dict[int, str] = {}
            for c in row.iterchildren(f"{NS}c"):
                t = c.get("t")
                if t == "inlineStr":
                    v = "".join(c.itertext())
                else:
                    el = c.find(f"{NS}v")
                    v = el.text if el is not None else ""
                values[col_index(c.get("r"))] = v or ""
            row.clear()
            while row.getprevious() is not None:
                del row.getparent()[0]
            if values:
                width = max(values) + 1
                yield [values.get(i, "") for i in range(width)]


def num(v: str) -> Decimal | None:
    v = (v or "").replace(",", "").replace("`", "").strip()
    if not v:
        return None
    try:
        return Decimal(v)
    except InvalidOperation:
        return None


def day(v: str) -> date | None:
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", (v or "").strip())
    return date(*map(int, m.groups())) if m else None


def cpv_split(v: str) -> tuple[str | None, str | None]:
    m = re.match(r"\s*(.*?)\s*\((\d{8})\)\s*$", v or "")
    return (m.group(2), m.group(1)) if m else (None, (v or "").strip() or None)


def to_record(header: list[str], row: list[str]) -> dict | None:
    raw = {}
    for i, h in enumerate(header):
        key = COLUMNS.get(h.strip())
        if key:
            raw[key] = (row[i] if i < len(row) else "").strip()
    try:
        tm_id = int(raw.get("tm_id") or "")
    except ValueError:
        return None
    rec = {k: raw.get(k) or None for k in (
        "reg_number", "procedure_name", "status_name", "buyer_name", "buyer_code", "cpvs",
        "currency", "vat_note", "delivery_term", "bidders", "supplier_name", "supplier_code",
        "supplier_country")}
    rec["tm_id"] = tm_id
    m = re.search(r"\(([A-Z0-9]{2,5})\)", raw.get("procedure_name") or "")
    rec["procedure_code"] = m.group(1) if m else None
    rec["cpv_code"], rec["cpv_name"] = cpv_split(raw.get("cpv_main", ""))
    for k in ("published_on", "bids_start_on", "bids_deadline_on"):
        rec[k] = day(raw.get(k, ""))
    for k in ("estimated_value", "lowest_bid", "initial_value", "final_value"):
        rec[k] = num(raw.get(k, ""))
    bc = num(raw.get("bidders_count", ""))
    rec["bidders_count"] = int(bc) if bc is not None else None
    desc = raw.get("description") or ""
    rec["description"] = desc[:DESCRIPTION_MAX] or None
    # მონაცემთა შეცდომები: საბოლოო ფასი > 3 × სავარაუდოზე — ანალიტიკიდან გამოირიცხება
    est, fin = rec["estimated_value"], rec["final_value"]
    rec["is_outlier"] = bool(est and fin and est > 0 and fin > 3 * est)
    return rec


def download(dest_dir: str, log=print) -> str:
    path = os.path.join(dest_dir, "main_all.zip")
    with requests.get(URL, stream=True, timeout=120,
                      headers={"User-Agent": "procurement-assistant/0.2"}) as r:
        r.raise_for_status()
        with open(path, "wb") as fh:
            for chunk in r.iter_content(1 << 20):
                fh.write(chunk)
    log(f"[tm] გადმოწერილია {os.path.getsize(path) // (1 << 20)} MB")
    with zipfile.ZipFile(path) as zf:
        name = next(n for n in zf.namelist() if n.endswith(".xlsx"))
        zf.extract(name, dest_dir)
    os.remove(path)
    return os.path.join(dest_dir, name)


def copy_value(v) -> str | None:
    if v is None:
        return None
    if isinstance(v, bool):
        return "t" if v else "f"
    return str(v)


def import_file(conn, xlsx_path: str, log=print) -> dict:
    rows = iter_rows(xlsx_path)
    header = next(rows)
    missing = [h for h in COLUMNS if h not in [x.strip() for x in header]]
    if missing:
        raise ValueError(f"xlsx-ში არ არის სვეტები: {missing}")

    conn.execute("CREATE TEMP TABLE tm_stage (LIKE tm_tenders INCLUDING DEFAULTS) ON COMMIT DROP")
    n = skipped = 0
    with conn.cursor().copy(f"COPY tm_stage ({', '.join(DB_COLUMNS)}) FROM STDIN") as cp:
        for row in rows:
            rec = to_record(header, row)
            if rec is None:
                skipped += 1
                continue
            cp.write_row([copy_value(rec[c]) for c in DB_COLUMNS])
            n += 1
            if n % 100_000 == 0:
                log(f"[tm] {n} სტრიქონი")
    sets = ", ".join(f"{c} = EXCLUDED.{c}" for c in DB_COLUMNS if c != "tm_id")
    # მხოლოდ შეცვლილ სტრიქონებს ვაახლებთ — ასე ბაზა ყოველთვიურად არ „იბერება“
    cols_t = ", ".join(f"tm_tenders.{c}" for c in DB_COLUMNS)
    cols_x = ", ".join(f"EXCLUDED.{c}" for c in DB_COLUMNS)
    # ერთ ID-ზე რამდენიმე სტრიქონი შეიძლება იყოს — ვიღებთ ერთს
    upserted = conn.execute(f"""
        INSERT INTO tm_tenders ({', '.join(DB_COLUMNS)}, imported_at)
        SELECT DISTINCT ON (tm_id) {', '.join(DB_COLUMNS)}, now() FROM tm_stage ORDER BY tm_id
        ON CONFLICT (tm_id) DO UPDATE SET {sets}, imported_at = now()
        WHERE ({cols_t}) IS DISTINCT FROM ({cols_x})""").rowcount
    total = conn.execute("SELECT count(*) FROM tm_tenders").fetchone()[0]
    outliers = conn.execute("SELECT count(*) FROM tm_tenders WHERE is_outlier").fetchone()[0]
    conn.execute("REFRESH MATERIALIZED VIEW tm_cpv_stats")
    conn.execute("REFRESH MATERIALIZED VIEW tm_buyer_stats")
    conn.commit()
    return {"rows": n, "skipped": skipped, "new_or_changed": upserted, "total": total,
            "outliers": outliers}


def import_tendermonitor(conn, log=print, xlsx_path: str | None = None) -> dict:
    if xlsx_path:
        return import_file(conn, xlsx_path, log)
    with tempfile.TemporaryDirectory() as tmp:
        return import_file(conn, download(tmp, log), log)
