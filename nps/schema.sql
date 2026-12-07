-- Esquema do banco para o sistema de NPS da clínica
-- Rode este script uma vez no seu banco Postgres antes de subir o servidor.

CREATE TABLE IF NOT EXISTS responses (
  id             SERIAL PRIMARY KEY,
  protocol       TEXT,                   -- NPS-AAMMDD-0042 (gerado pelo servidor; índice único criado por ele)
  score          SMALLINT NOT NULL CHECK (score BETWEEN 0 AND 10),
  sector         TEXT NOT NULL,
  comment        TEXT DEFAULT '',
  contact_name   TEXT DEFAULT '',
  contact_phone  TEXT DEFAULT '',
  resolved       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices para acelerar os filtros do painel (período e setor)
CREATE INDEX IF NOT EXISTS idx_responses_created_at ON responses (created_at);
CREATE INDEX IF NOT EXISTS idx_responses_sector ON responses (sector);
