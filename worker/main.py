"""შესყიდვების ასისტენტის worker.

ეტაპი 1: მხოლოდ ჩონჩხი — ამოწმებს ბაზასთან კავშირს და წერს ჩანაწერს worker_runs-ში.
ეტაპი 2-ში აქ დაემატება ოფიციალური სისტემიდან (tenders.procurement.gov.ge) ყოველდღიური
წამოღება და Tendermonitor-ის თვიური იმპორტი.

გაშვება: python main.py [job]   (ნაგულისხმევი job: heartbeat)
"""

import json
import os
import sys

import psycopg


def run(job: str) -> None:
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL არ არის მითითებული")
    with psycopg.connect(url) as conn:
        run_id = conn.execute(
            "INSERT INTO worker_runs (job, status) VALUES (%s, 'running') RETURNING id", (job,)
        ).fetchone()[0]
        conn.commit()
        try:
            if job == "heartbeat":
                details = {"users": conn.execute("SELECT count(*) FROM users").fetchone()[0]}
            else:
                raise ValueError(f"უცნობი job: {job}")
            status = "ok"
        except Exception as exc:  # noqa: BLE001 — ნებისმიერი შეცდომა ჟურნალში ჩაიწეროს
            conn.rollback()
            details, status = {"error": str(exc)}, "error"
        conn.execute(
            "UPDATE worker_runs SET status = %s, finished_at = now(), details = %s WHERE id = %s",
            (status, json.dumps(details, ensure_ascii=False), run_id),
        )
        conn.commit()
    print(f"[worker] {job}: {status} {details}")
    if status != "ok":
        sys.exit(1)


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else "heartbeat")
