-- ეტაპი 2: ოფიციალური სისტემის (tenders.procurement.gov.ge) ტენდერები.
-- worker ყოველდღე იღებს ღია ტენდერებს (სტატუსი 10 და 20), დეტალებს და დოკუმენტაციას.

CREATE TABLE tenders (
  app_id            BIGINT PRIMARY KEY,           -- ოფიციალური სისტემის ID (?go=app_id)
  reg_number        TEXT,                         -- მაგ. NAT260026995
  procedure_code    TEXT,                         -- NAT, SPA, CON, MEP, DAP, ...
  procedure_name    TEXT,
  is_pricelist      BOOLEAN NOT NULL DEFAULT FALSE,
  status_code       INT,
  status_name       TEXT,
  buyer_id          BIGINT,
  buyer_name        TEXT,
  published_at      TIMESTAMPTZ,
  bids_start_at     TIMESTAMPTZ,
  bids_deadline_at  TIMESTAMPTZ,
  estimated_value   NUMERIC(16,2),                -- სავარაუდო ღირებულება (პრეისკურანტისას — პრეისკურანტის)
  contract_value    NUMERIC(16,2),                -- სახელშეკრულებო ღირებულება (პრეისკურანტით შესყიდვისას)
  currency          TEXT,
  cpv_code          TEXT,                         -- შესყიდვის კატეგორია (8 ციფრი)
  cpv_name          TEXT,
  cpv_codes         JSONB NOT NULL DEFAULT '[]',  -- კლასიფიკატორის კოდები [{code, name}]
  delivery_term     TEXT,
  description       TEXT,                         -- დამატებითი ინფორმაცია
  quantity          TEXT,
  price_step        NUMERIC(16,2),
  guarantee_amount  NUMERIC(16,2),
  guarantee_days    INT,
  vat_note          TEXT,
  last_modified     TEXT,                         -- „ბოლო შესწორება“ ოფიციალურ გვერდზე
  main_fields       JSONB,                        -- ძირითადი გვერდის ყველა ველი (label → value)
  docs              JSONB,                        -- დოკუმენტაცია [{title, text, files: [{name, url}]}]
  docs_text         TEXT,                         -- დოკუმენტაცია ერთ ტექსტად (AI-სთვის, ძებნისთვის)
  list_hash         TEXT,                         -- სიის ჩანაწერის ჰეში ცვლილების აღმოსაჩენად
  details_fetched_at TIMESTAMPTZ,
  docs_fetched_at   TIMESTAMPTZ,
  first_seen_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_open_at TIMESTAMPTZ,                  -- ბოლოს როდის იყო ღია ტენდერების სიაში
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX tenders_status_deadline_idx ON tenders (status_code, bids_deadline_at);
CREATE INDEX tenders_published_idx ON tenders (published_at DESC);
CREATE INDEX tenders_cpv_idx ON tenders (cpv_code);
CREATE INDEX tenders_buyer_idx ON tenders (buyer_id);
CREATE INDEX tenders_last_seen_idx ON tenders (last_seen_open_at);
