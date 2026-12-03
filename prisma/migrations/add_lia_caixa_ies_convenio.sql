-- Lia: caixa de e-mails que precisam de humano + convênio já existente/documento da IES (aditivo, sem perda de dados)
ALTER TABLE "institutions"
  ADD COLUMN IF NOT EXISTS "convenioConfirmadoPor" text,
  ADD COLUMN IF NOT EXISTS "convenioConfirmadoEm" timestamptz,
  ADD COLUMN IF NOT EXISTS "convenioObs" text,
  ADD COLUMN IF NOT EXISTS "convenioDocPath" text,
  ADD COLUMN IF NOT EXISTS "convenioDocNome" text,
  ADD COLUMN IF NOT EXISTS "convenioDocEm" timestamptz;

CREATE TABLE IF NOT EXISTS "lia_caixa" (
  "id" text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "status" text NOT NULL DEFAULT 'AGUARDA_HUMANO',
  "contatoTipo" text NOT NULL DEFAULT 'OUTRO',
  "contatoId" text,
  "contatoNome" text,
  "remetente" text NOT NULL,
  "assunto" text,
  "texto" text NOT NULL,
  "messageId" text,
  "envioId" text,
  "franchiseId" text,
  "instituicaoId" text,
  "intencao" text,
  "motivo" text,
  "resumoIA" text,
  "rascunhoIA" text,
  "respostaTexto" text,
  "respostaPor" text,
  "respostaEm" timestamptz,
  "respostaAnexos" jsonb,
  "acaoLia" text
);
CREATE INDEX IF NOT EXISTS "lia_caixa_status_createdAt_idx" ON "lia_caixa" ("status", "createdAt");
CREATE INDEX IF NOT EXISTS "lia_caixa_remetente_idx" ON "lia_caixa" ("remetente");
ALTER TABLE "lia_caixa" ENABLE ROW LEVEL SECURITY;
