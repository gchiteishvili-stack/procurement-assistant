-- ეტაპი 2: Tendermonitor.ge-ს სრული ბაზა (2010-დან) ბაზრის ანალიტიკისთვის.
-- worker თვეში ერთხელ ანახლებს (main_all.zip). tm_id ოფიციალურ app_id-ს არ ემთხვევა;
-- ოფიციალურ ტენდერთან კავშირი — reg_number-ით.

CREATE TABLE tm_tenders (
  tm_id            BIGINT PRIMARY KEY,
  reg_number       TEXT,
  procedure_code   TEXT,
  procedure_name   TEXT,
  status_name      TEXT,
  buyer_name       TEXT,
  buyer_code       TEXT,          -- საიდენტიფიკაციო კოდი
  cpv_code         TEXT,
  cpv_name         TEXT,
  cpvs             TEXT,
  published_on     DATE,
  bids_start_on    DATE,
  bids_deadline_on DATE,
  bidders_count    INT,
  estimated_value  NUMERIC(16,2),
  lowest_bid       NUMERIC(16,2),
  initial_value    NUMERIC(16,2),
  final_value      NUMERIC(16,2),  -- ხელშეკრულების ღირებულება
  currency         TEXT,
  vat_note         TEXT,
  delivery_term    TEXT,
  description      TEXT,           -- შემოკლებული (600 სიმბოლო)
  bidders          TEXT,
  supplier_name    TEXT,
  supplier_code    TEXT,
  supplier_country TEXT,
  is_outlier       BOOLEAN NOT NULL DEFAULT FALSE,  -- საბოლოო ფასი > 3 × სავარაუდოზე
  imported_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX tm_tenders_reg_idx ON tm_tenders (reg_number);
CREATE INDEX tm_tenders_cpv_idx ON tm_tenders (cpv_code, published_on);
CREATE INDEX tm_tenders_buyer_idx ON tm_tenders (buyer_code, published_on);
CREATE INDEX tm_tenders_supplier_idx ON tm_tenders (supplier_code);
CREATE INDEX tm_tenders_published_idx ON tm_tenders (published_on);

-- CPV კატეგორია × წელი: რაოდენობა, ღირებულებები, ეკონომია, კონკურენცია
CREATE MATERIALIZED VIEW tm_cpv_stats AS
SELECT cpv_code,
       max(cpv_name) AS cpv_name,
       extract(year FROM published_on)::int AS year,
       count(*) AS tenders,
       count(*) FILTER (WHERE status_name = 'ხელშეკრულება დადებულია') AS contracts,
       count(*) FILTER (WHERE status_name = 'არ შედგა') AS failed,
       sum(estimated_value) AS estimated_total,
       sum(final_value) FILTER (WHERE status_name = 'ხელშეკრულება დადებულია') AS contract_total,
       avg(1 - final_value / NULLIF(estimated_value, 0))
         FILTER (WHERE status_name = 'ხელშეკრულება დადებულია' AND final_value > 0) AS avg_savings,
       avg(bidders_count) AS avg_bidders,
       count(DISTINCT supplier_code) AS suppliers
FROM tm_tenders
WHERE NOT is_outlier AND cpv_code IS NOT NULL AND published_on IS NOT NULL
GROUP BY cpv_code, extract(year FROM published_on)
WITH NO DATA;
CREATE UNIQUE INDEX tm_cpv_stats_idx ON tm_cpv_stats (cpv_code, year);

-- შემსყიდველი × წელი
CREATE MATERIALIZED VIEW tm_buyer_stats AS
SELECT buyer_code,
       max(buyer_name) AS buyer_name,
       extract(year FROM published_on)::int AS year,
       count(*) AS tenders,
       count(*) FILTER (WHERE status_name = 'ხელშეკრულება დადებულია') AS contracts,
       count(*) FILTER (WHERE status_name = 'არ შედგა') AS failed,
       sum(estimated_value) AS estimated_total,
       sum(final_value) FILTER (WHERE status_name = 'ხელშეკრულება დადებულია') AS contract_total,
       avg(bidders_count) AS avg_bidders
FROM tm_tenders
WHERE NOT is_outlier AND buyer_code IS NOT NULL AND published_on IS NOT NULL
GROUP BY buyer_code, extract(year FROM published_on)
WITH NO DATA;
CREATE UNIQUE INDEX tm_buyer_stats_idx ON tm_buyer_stats (buyer_code, year);
