-- Funil SDR do CRM de Franquias: local resolvido, qualificação, score, cadência e reunião.
-- Apenas ADICIONA colunas em franquia_leads. Não altera nem apaga dados existentes.
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS "codigoIbge"        TEXT;
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS qualificacao        JSONB;
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS "qualificadoEm"     TIMESTAMPTZ(6);
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS "scoreSdr"          INTEGER;
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS temperatura         TEXT;
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS "cadenciaTipo"      TEXT;
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS "cadenciaPasso"     INTEGER NOT NULL DEFAULT 0;
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS "cadenciaProximoEm" TIMESTAMPTZ(6);
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS "cadenciaPausada"   BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS "motivoPerda"       TEXT;
ALTER TABLE franquia_leads ADD COLUMN IF NOT EXISTS "reuniaoEm"         TIMESTAMPTZ(6);
CREATE INDEX IF NOT EXISTS franquia_leads_cadencia_idx ON franquia_leads ("cadenciaProximoEm");
