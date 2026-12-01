-- Reference DDL mirroring initDb() in db.js. The application creates these
-- tables itself on boot (CREATE TABLE IF NOT EXISTS); this file exists so a
-- fresh database can be provisioned or reviewed by hand. It is never run
-- automatically and must not be pointed at production without owner review.
CREATE TABLE IF NOT EXISTS price_ticks (
  symbol TEXT NOT NULL, ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  price DOUBLE PRECISION NOT NULL, src TEXT);
CREATE INDEX IF NOT EXISTS price_ticks_sym_ts ON price_ticks (symbol, ts DESC);
CREATE TABLE IF NOT EXISTS price_daily (
  symbol TEXT NOT NULL, day DATE NOT NULL,
  open DOUBLE PRECISION, high DOUBLE PRECISION, low DOUBLE PRECISION, close DOUBLE PRECISION,
  n INT NOT NULL DEFAULT 1, src TEXT, PRIMARY KEY (symbol, day));
CREATE TABLE IF NOT EXISTS contact_messages (
  id SERIAL PRIMARY KEY, ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  name TEXT, email TEXT, message TEXT, ip TEXT);
CREATE TABLE IF NOT EXISTS api_keys (
  key TEXT PRIMARY KEY, email TEXT NOT NULL, purpose TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), disabled BOOLEAN NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS alerts (
  id SERIAL PRIMARY KEY, email TEXT NOT NULL, sym TEXT NOT NULL, dir TEXT NOT NULL,
  target DOUBLE PRECISION NOT NULL, label TEXT, lang TEXT, token TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), fired_at TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS alerts_active ON alerts (sym) WHERE fired_at IS NULL;
CREATE TABLE IF NOT EXISTS api_clients (
  id SERIAL PRIMARY KEY, email TEXT NOT NULL, purpose TEXT,
  requested_plan TEXT NOT NULL DEFAULT 'free', requested_scopes TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending', plan TEXT NOT NULL DEFAULT 'free',
  scopes TEXT[] NOT NULL DEFAULT '{}', api_key TEXT UNIQUE, status_token TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), approved_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ, provider TEXT, provider_ref TEXT, note TEXT);
CREATE INDEX IF NOT EXISTS api_clients_status ON api_clients (status);
-- Retention (enforced by pruneTicks() in db.js, shown here for reference):
-- DELETE FROM price_ticks WHERE ts < now() - interval '30 days';
