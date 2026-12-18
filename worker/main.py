"""შესყიდვების ასისტენტის worker (Railway cron, ყოველდღე 03:00 UTC).

გაშვება: python main.py [job]
  daily       — ოფიციალური სისტემის ღია ტენდერები; თვის 1-ელ რიცხვში ასევე Tendermonitor
  spa         — მხოლოდ ოფიციალური სისტემის ღია ტენდერები
  tendermonitor [xlsx] — Tendermonitor.ge-ს სრული ბაზის იმპორტი (ან ლოკალური xlsx ფაილიდან)
  heartbeat   — ბაზასთან კავშირის შემოწმება
ნაგულისხმევი: daily
"""

import json
import os
import sys
from datetime import datetime, timezone

import psycopg


def log(msg: str) -> None:
    print(msg, flush=True)


def tm_due(conn) -> bool:
    """Tendermonitor ახლდება თვეში ერთხელ: თუ ბოლო წარმატებული იმპორტი 25 დღეზე ძველია."""
    row = conn.execute(
        """SELECT max(finished_at) FROM worker_runs
           WHERE job = 'tendermonitor' AND status = 'ok'"""
    ).fetchone()
    last = row[0]
    return last is None or (datetime.now(timezone.utc) - last).days >= 25


def run_job(conn, job: str, args: list[str]) -> dict:
    if job == "heartbeat":
        return {"users": conn.execute("SELECT count(*) FROM users").fetchone()[0]}
    if job == "spa":
        import spa
        return spa.sync_open_tenders(conn, log=log)
    if job == "tendermonitor":
        import tendermonitor
        return tendermonitor.import_tendermonitor(conn, log=log, xlsx_path=args[0] if args else None)
    raise ValueError(f"უცნობი job: {job}")


def run(job: str, args: list[str]) -> bool:
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL არ არის მითითებული")
    with psycopg.connect(url) as conn:
        run_id = conn.execute(
            "INSERT INTO worker_runs (job, status) VALUES (%s, 'running') RETURNING id", (job,)
        ).fetchone()[0]
        conn.commit()
        try:
            details = run_job(conn, job, args)
            status = "ok"
        except Exception as exc:  # noqa: BLE001 — ნებისმიერი შეცდომა ჟურნალში ჩაიწეროს
            conn.rollback()
            details, status = {"error": f"{type(exc).__name__}: {exc}"}, "error"
        conn.execute(
            "UPDATE worker_runs SET status = %s, finished_at = now(), details = %s WHERE id = %s",
            (status, json.dumps(details, ensure_ascii=False, default=str), run_id),
        )
        conn.commit()
    log(f"[worker] {job}: {status} {json.dumps(details, ensure_ascii=False, default=str)}")
    return status == "ok"


def main() -> None:
    job = sys.argv[1] if len(sys.argv) > 1 else "daily"
    args = sys.argv[2:]
    if job == "daily":
        ok = run("spa", [])
        with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
            due = tm_due(conn)
        if due:
            ok = run("tendermonitor", []) and ok
    else:
        ok = run(job, args)
    if not ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
