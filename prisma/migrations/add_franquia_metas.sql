-- Metas de venda de franquia por região (Brasil ou UF) e ano. Apenas CRIA uma tabela nova; não altera nem apaga dados existentes.
CREATE TABLE IF NOT EXISTS franquia_metas (
  id          TEXT PRIMARY KEY,
  escopo      TEXT NOT NULL,            -- BRASIL | UF
  chave       TEXT NOT NULL,            -- "BR" ou a sigla da UF
  ano         INTEGER NOT NULL,
  "metaVendas" INTEGER NOT NULL,
  observacao  TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  UNIQUE (escopo, chave, ano)
);
CREATE INDEX IF NOT EXISTS franquia_metas_ano_idx ON franquia_metas (ano);
