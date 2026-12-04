-- Agenda de reuniões de venda de franquia. Apenas CRIA uma tabela nova; não altera nem apaga dados existentes.
CREATE TABLE IF NOT EXISTS franquia_reunioes (
  id             TEXT PRIMARY KEY,
  "leadId"       TEXT NOT NULL REFERENCES franquia_leads(id) ON DELETE CASCADE,
  inicio         TIMESTAMPTZ(6) NOT NULL,
  "duracaoMin"   INTEGER NOT NULL DEFAULT 45,
  formato        TEXT NOT NULL DEFAULT 'online',
  link           TEXT,
  status         TEXT NOT NULL DEFAULT 'agendada',
  observacao     TEXT,
  "confirmadaEm" TIMESTAMPTZ(6),
  "lembrete24hEm" TIMESTAMPTZ(6),
  "lembrete2hEm"  TIMESTAMPTZ(6),
  "createdAt"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updatedAt"    TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS franquia_reunioes_lead_idx ON franquia_reunioes ("leadId");
CREATE INDEX IF NOT EXISTS franquia_reunioes_inicio_idx ON franquia_reunioes (inicio);
CREATE INDEX IF NOT EXISTS franquia_reunioes_status_idx ON franquia_reunioes (status);
