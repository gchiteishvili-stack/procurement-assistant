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
- `src/app/app/prepare` — ტენდერის მომზადება: პროცედურა და ვადები (`src/lib/procedure.ts`), ბაზრის სურათი CPV-ზე (`src/lib/market.ts`, Tendermonitor-ის არქივიდან)
- `src/app/app/my` — „ჩემი ტენდერები“: 8 ეტაპი (`src/lib/stages.ts`), ჩეკლისტი, ველები, წინადადებები, შეკითხვები; ცხრილები `my_tenders`, `my_tender_docs`, `my_tender_questions`
- `src/lib/ai.ts` + `src/app/api/my-tenders/[id]/generate` — AI დოკუმენტები (Claude Sonnet 5.5, სტრიმინგი), ხარჯი იწერება `ai_usage`-ში; `.../docx` — Word ფაილი
- ტესტები: `npm test` (პროცედურის წესები)

## ლოკალურად
```bash
cp .env.example .env.local   # შეავსე DATABASE_URL და APP_PASSWORD
npm install
npm run migrate
npm run dev
```
შესასვლელად `.env.local`-ში მიუთითე `APP_PASSWORD`. AI დოკუმენტებისთვის — `ANTHROPIC_API_KEY` (გარეშე ყველაფერი მუშაობს AI ღილაკების გარდა).

## Railway
- სერვისი `web`: რეპოზიტორიის ფესვი, `railway.json`
- სერვისი `worker`: Root Directory `/worker`, cron ყოველდღე 03:00 UTC
- PostgreSQL: `DATABASE_URL=${{Postgres.DATABASE_URL}}` ორივე სერვისზე
- web სერვისზე: `APP_PASSWORD`, `ANTHROPIC_API_KEY`
