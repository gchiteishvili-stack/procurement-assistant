# შესყიდვების ასისტენტი

AI-დამხმარე სახელმწიფო შესყიდვების სპეციალისტისთვის (შემსყიდველის მხარე).

## სტრუქტურა
- `src/` — Next.js 16 ვებ-აპი (App Router, Cache Components, Tailwind)
  - `src/lib/auth.ts` — შესვლა ერთი პაროლით (`APP_PASSWORD`), სესიები ბაზაში
  - `src/app/api/health` — ჯანმრთელობის შემოწმება (Railway healthcheck)
- `db/migrations/` — SQL მიგრაციები; `npm run migrate` (Railway-ზე pre-deploy)
- `worker/` — Python worker (Railway cron, ყოველდღე 03:00 UTC): `python main.py daily`
  - `spa.py` — ოფიციალური სისტემის (tenders.procurement.gov.ge) ღია ტენდერები: სია, დეტალები, დოკუმენტაცია → ცხრილი `tenders`
  - `tendermonitor.py` — Tendermonitor.ge-ს სრული არქივი (2010-დან, ~510 ათასი) → `tm_tenders`, ანალიტიკის ხედები `tm_cpv_stats`, `tm_buyer_stats`; თვეში ერთხელ
  - ცალკე გაშვება: `python main.py spa`, `python main.py tendermonitor [ფაილი.xlsx]`
  - ყოველი გაშვება იწერება `worker_runs`-ში
- `src/app/app/tenders` — ღია ტენდერების სია და ტენდერის გვერდი

## ლოკალურად
```bash
cp .env.example .env.local   # შეავსე DATABASE_URL და APP_PASSWORD
npm install
npm run migrate
npm run dev
```
შესასვლელად `.env.local`-ში მიუთითე `APP_PASSWORD`.

## Railway
- სერვისი `web`: რეპოზიტორიის ფესვი, `railway.json`
- სერვისი `worker`: Root Directory `/worker`, cron ყოველდღე 03:00 UTC
- PostgreSQL: `DATABASE_URL=${{Postgres.DATABASE_URL}}` ორივე სერვისზე
