-- ეტაპი 3: ტენდერის მომზადება და მართვა („ჩემი ტენდერები“).
-- ყოველი ტენდერი ეკუთვნის ერთ მომხმარებელს; ეტაპები, ჩეკლისტი, ველები და
-- წინადადებები ინახება JSONB-ში, AI დოკუმენტები — ცალკე ცხრილში.

CREATE TABLE my_tenders (
  id               BIGSERIAL PRIMARY KEY,
  user_id          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,                      -- რას ყიდულობს
  org_type         TEXT NOT NULL DEFAULT 'gov',        -- gov | b2b
  org_name         TEXT,                               -- შემსყიდველი ორგანიზაცია
  category         TEXT NOT NULL DEFAULT 'goods',      -- goods | services | works
  description      TEXT,                               -- აღწერა და მოთხოვნები
  cpv_code         TEXT,
  cpv_name         TEXT,
  estimated_value  NUMERIC(16,2),                      -- ₾ დღგ-ს ჩათვლით
  delivery_term    TEXT,
  place            TEXT,
  flags            JSONB NOT NULL DEFAULT '{}',        -- {design, urgent, exclusive}
  procedure_code   TEXT,                               -- NAT/SPA, SMP, CNT, B2B
  procedure_name   TEXT,
  min_days         INT,                                -- მინიმალური ვადა წინადადებებისთვის
  stage            INT NOT NULL DEFAULT 0,             -- 0..7 (8 ეტაპი)
  checklist        JSONB NOT NULL DEFAULT '{}',        -- {"prep0": true, ...}
  fields           JSONB NOT NULL DEFAULT '{}',        -- {"reg": "...", "bidEnd": "2026-12-30", ...}
  bids             JSONB NOT NULL DEFAULT '[]',        -- [{name, price, note}]
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX my_tenders_user_idx ON my_tenders (user_id, updated_at DESC);

CREATE TABLE my_tender_docs (
  tender_id     BIGINT NOT NULL REFERENCES my_tenders(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL,                          -- draft, mrsreq, order, contract, ...
  content       TEXT NOT NULL DEFAULT '',
  model         TEXT,                                   -- ბოლოს რომელმა მოდელმა შეადგინა
  generated_at  TIMESTAMPTZ,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tender_id, kind)
);

-- პრეტენდენტების შეკითხვები და პასუხების პროექტები
CREATE TABLE my_tender_questions (
  id          BIGSERIAL PRIMARY KEY,
  tender_id   BIGINT NOT NULL REFERENCES my_tenders(id) ON DELETE CASCADE,
  question    TEXT NOT NULL,
  answer      TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX my_tender_questions_tender_idx ON my_tender_questions (tender_id, created_at);

-- AI-ხარჯის აღრიცხვა (ეტაპ 5-ში ლიმიტებისთვის)
CREATE TABLE ai_usage (
  id                 BIGSERIAL PRIMARY KEY,
  user_id            BIGINT REFERENCES users(id) ON DELETE SET NULL,
  tender_id          BIGINT REFERENCES my_tenders(id) ON DELETE SET NULL,
  kind               TEXT NOT NULL,
  model              TEXT NOT NULL,
  input_tokens       INT NOT NULL DEFAULT 0,
  output_tokens      INT NOT NULL DEFAULT 0,
  cache_read_tokens  INT NOT NULL DEFAULT 0,
  cache_write_tokens INT NOT NULL DEFAULT 0,
  cost_usd           NUMERIC(10,5),
  status             TEXT NOT NULL DEFAULT 'ok',          -- ok | refusal | error | max_tokens
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_user_created_idx ON ai_usage (user_id, created_at DESC);
