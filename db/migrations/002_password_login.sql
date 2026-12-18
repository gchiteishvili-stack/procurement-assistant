-- შესვლა პაროლით (APP_PASSWORD Railway Variables-ში). წარუმატებელი მცდელობების აღრიცხვა.
CREATE TABLE login_attempts (
  id         BIGSERIAL PRIMARY KEY,
  ip         TEXT,
  success    BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_ip_created_idx ON login_attempts (ip, created_at DESC);
DROP TABLE IF EXISTS login_tokens;
