-- ეტაპი 1: მომხმარებლები და ავტორიზაცია ელფოსტით (ერთჯერადი ბმული)
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE users (
  id            BIGSERIAL PRIMARY KEY,
  email         CITEXT NOT NULL UNIQUE,
  name          TEXT,
  organization  TEXT,
  plan          TEXT NOT NULL DEFAULT 'free',
  is_admin      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

-- ერთჯერადი შესვლის ბმულები. ინახება მხოლოდ ტოკენის SHA-256 ჰეში.
CREATE TABLE login_tokens (
  id          BIGSERIAL PRIMARY KEY,
  email       CITEXT NOT NULL,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  requested_ip TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX login_tokens_email_created_idx ON login_tokens (email, created_at DESC);

-- სესიები. ქუქიში მხოლოდ შემთხვევითი ID, ბაზაში — მისი ჰეში.
CREATE TABLE sessions (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  expires_at   TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_agent   TEXT
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- Python worker-ის გაშვებების ჟურნალი (ეტაპი 2-ში დაემატება მონაცემთა ცხრილები)
CREATE TABLE worker_runs (
  id          BIGSERIAL PRIMARY KEY,
  job         TEXT NOT NULL,
  status      TEXT NOT NULL,
  started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  details     JSONB
);
