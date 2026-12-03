-- CRM Franquias: território (dados do IBGE por município) e ocupação por unidade.
-- Apenas cria tabelas novas. Não altera nem apaga nada existente.
CREATE TABLE IF NOT EXISTS territorio_municipios (
  "codigoIbge"    TEXT PRIMARY KEY,
  nome            TEXT NOT NULL,
  uf              TEXT NOT NULL,
  populacao       INTEGER,
  "populacao2010" INTEGER,
  empresas        INTEGER,
  "empresasAno"   INTEGER,
  "pibMil"        DOUBLE PRECISION,
  "pibAno"        INTEGER,
  latitude        DOUBLE PRECISION,
  longitude       DOUBLE PRECISION,
  chave           TEXT NOT NULL DEFAULT '',
  "createdAt"     TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updatedAt"     TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS territorio_municipios_uf_idx ON territorio_municipios (uf);
CREATE INDEX IF NOT EXISTS territorio_municipios_chave_idx ON territorio_municipios (chave);

CREATE TABLE IF NOT EXISTS territorio_subareas (
  id           TEXT PRIMARY KEY,
  "codigoIbge" TEXT NOT NULL REFERENCES territorio_municipios("codigoIbge") ON DELETE CASCADE,
  nome         TEXT NOT NULL,
  chave        TEXT NOT NULL,
  populacao    INTEGER,
  tipo         TEXT NOT NULL DEFAULT 'BAIRRO'
);
CREATE INDEX IF NOT EXISTS territorio_subareas_codigo_idx ON territorio_subareas ("codigoIbge");
CREATE INDEX IF NOT EXISTS territorio_subareas_chave_idx ON territorio_subareas (chave);

CREATE TABLE IF NOT EXISTS territorio_ocupacoes (
  id            TEXT PRIMARY KEY,
  "codigoIbge"  TEXT NOT NULL REFERENCES territorio_municipios("codigoIbge") ON DELETE CASCADE,
  "franchiseId" TEXT,
  "leadId"      TEXT,
  bairro        TEXT,
  tipo          TEXT NOT NULL DEFAULT 'ATIVA',
  observacao    TEXT,
  "createdAt"   TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS territorio_ocupacoes_codigo_idx ON territorio_ocupacoes ("codigoIbge");
CREATE INDEX IF NOT EXISTS territorio_ocupacoes_franchise_idx ON territorio_ocupacoes ("franchiseId");
