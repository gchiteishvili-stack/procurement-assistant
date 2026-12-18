# შესყიდვების ასისტენტი

AI-დამხმარე სახელმწიფო შესყიდვების სპეციალისტისთვის (შემსყიდველის მხარე).

## სტრუქტურა
- `src/` — Next.js 16 ვებ-აპი (App Router, Cache Components, Tailwind)
  - `src/lib/auth.ts` — შესვლა ერთი პაროლით (`APP_PASSWORD`), სესიები ბაზაში
  - `src/app/api/health` — ჯანმრთელობის შემოწმება (Railway healthcheck)
- `db/migrations/` — SQL მიგრაციები; `npm run migrate` (Railway-ზე pre-deploy)
- `worker/` — Python worker (Railway cron); ეტაპი 2-ში — მონაცემთა წამოღება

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
