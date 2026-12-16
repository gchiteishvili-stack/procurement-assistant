# შესყიდვების ასისტენტი

AI-დამხმარე სახელმწიფო შესყიდვების სპეციალისტისთვის (შემსყიდველის მხარე).

## სტრუქტურა
- `src/` — Next.js 16 ვებ-აპი (App Router, Cache Components, Tailwind)
  - `src/lib/auth.ts` — ელფოსტით შესვლა ერთჯერადი ბმულით, სესიები ბაზაში
  - `src/lib/mail.ts` — წერილები Resend-ით (გასაღების გარეშე — ლოგში)
  - `src/app/api/health` — ჯანმრთელობის შემოწმება (Railway healthcheck)
- `db/migrations/` — SQL მიგრაციები; `npm run migrate` (Railway-ზე pre-deploy)
- `worker/` — Python worker (Railway cron); ეტაპი 2-ში — მონაცემთა წამოღება

## ლოკალურად
```bash
cp .env.example .env.local   # შეავსე DATABASE_URL
npm install
npm run migrate
npm run dev
```
შესვლის ბმული RESEND_API_KEY-ის გარეშე ტერმინალში დაიბეჭდება.

## Railway
- სერვისი `web`: რეპოზიტორიის ფესვი, `railway.json`
- სერვისი `worker`: Root Directory `/worker`, cron ყოველდღე 03:00 UTC
- PostgreSQL: `DATABASE_URL=${{Postgres.DATABASE_URL}}` ორივე სერვისზე
