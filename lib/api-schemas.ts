/**
 * api-schemas.ts — Schemas Zod para validação nas APIs
 * Sprint 02 — SEC-014 + SEC-015
 *
 * Validações de entrada para as rotas críticas do sistema.
 */

import { z } from "zod";

// ── Utilitários ───────────────────────────────────────────────────────────

function validarCPF(cpf: string): boolean {
  const d = cpf.replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += +d[i] * (10 - i);
  let r = (sum * 10) % 11;
  if (r === 10 || r === 11) r = 0;
  if (r !== +d[9]) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += +d[i] * (11 - i);
  r = (sum * 10) % 11;
  if (r === 10 || r === 11) r = 0;
  return r === +d[10];
}

function validarCNPJ(cnpj: string): boolean {
  const d = cnpj.replace(/\D/g, "");
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (nums: number[], weights: number[]) =>
    nums.reduce((acc, n, i) => acc + n * weights[i], 0);
  const digits = d.split("").map(Number);
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const r1 = calc(digits.slice(0, 12), w1) % 11;
  if ((r1 < 2 ? 0 : 11 - r1) !== digits[12]) return false;
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const r2 = calc(digits.slice(0, 13), w2) % 11;
  return (r2 < 2 ? 0 : 11 - r2) === digits[13];
}

// ── Tipos base ────────────────────────────────────────────────────────────

export const emailField = z.string().email("E-mail inválido.").max(255).optional().nullable().or(z.literal(""));
export const telField    = z.string().max(20).optional().nullable();
export const cepField    = z.string().max(10).optional().nullable();

// ── Schemas de API ────────────────────────────────────────────────────────

export const criarEmpresaSchema = z.object({
  name:             z.string().min(2, "Nome obrigatório.").max(200),
  razaoSocial:      z.string().max(200).optional().nullable().or(z.literal("")),
  cnpj:             z.string().min(11).max(20).refine(validarCNPJ, { message: "CNPJ inválido." }),
  email:            z.string().email("E-mail inválido.").max(255),
  cidade:           z.string().min(2, "Cidade obrigatória.").max(100),
  setor:            z.string().max(100).optional().nullable(),
  telefone:         telField,
  responsavel:      z.string().max(150).optional().nullable(),
  cargoResponsavel: z.string().max(100).optional().nullable(),
  endereco:         z.string().max(300).optional().nullable(),
  bairro:           z.string().max(100).optional().nullable(),
  uf:               z.string().max(2).optional().nullable(),
  cep:              cepField,
  site:             z.string().max(300).optional().nullable(),
  emailFinanceiro:  emailField,
  franchiseId:      z.string().optional().nullable(),
});

export const criarEstudanteSchema = z.object({
  nome:              z.string().min(2, "Nome obrigatório.").max(200),
  email:             z.string().email("E-mail inválido.").max(255),
  curso:             z.string().min(2, "Curso obrigatório.").max(200),
  cpf:               z.string().max(20).optional().nullable()
                       .refine((v) => !v || validarCPF(v), { message: "CPF inválido." }),
  celular:           telField,
  telefone:          telField,
  cep:               cepField,
  cidade:            z.string().max(100).optional().nullable(),
  uf:                z.string().max(2).optional().nullable(),
  observacoes:       z.string().max(2000).optional().nullable(),
  periodo:           z.string().max(50).optional().nullable(),
  previsaoConclusao: z.string().max(20).optional().nullable(),
  franchiseId:       z.string().optional().nullable(),
  institutionId:     z.string().optional().nullable(),
  senha:             z.string().max(100).optional().nullable(),
  dataNasc:          z.string().optional().nullable(),
  sexo:              z.string().max(20).optional().nullable(),
  rg:                z.string().max(30).optional().nullable(),
  endereco:          z.string().max(300).optional().nullable(),
  bairro:            z.string().max(100).optional().nullable(),
  semestre:          z.string().max(20).optional().nullable(),
  menorDeIdade:      z.boolean().optional().nullable(),
  nomeResponsavel:   z.string().max(200).optional().nullable(),
});

export const criarLancamentoSchema = z.object({
  descricao:     z.string().min(1, "Descrição obrigatória.").max(500),
  tipo:          z.string().min(1, "Tipo obrigatório."),
  valor:         z.union([z.number(), z.string()]).refine(
    (v) => !isNaN(Number(v)) && Number(v) > 0,
    { message: "Valor deve ser um número positivo." }
  ),
  categoria:     z.string().min(1, "Categoria obrigatória.").max(100),
  status:        z.string().optional(),
  recorrente:    z.boolean().optional(),
  diaVencimento: z.union([z.number(), z.string()]).optional().nullable(),
  vencimentoAt:  z.string().optional().nullable(),
  companyId:     z.string().optional().nullable(),
  contractId:    z.string().optional().nullable(),
});

export const criarLeadSchema = z.object({
  empresa:        z.string().min(1, "Nome da empresa obrigatório.").max(200),
  contato:        z.string().max(150).optional().nullable(),
  cargo:          z.string().max(100).optional().nullable(),
  email:          emailField,
  telefone:       telField,
  whatsapp:       telField,
  instagram:      z.string().max(100).optional().nullable(),
  linkedin:       z.string().max(300).optional().nullable(),
  cidade:         z.string().max(100).optional().nullable(),
  uf:             z.string().max(2).optional().nullable(),
  setor:          z.string().max(100).optional().nullable(),
  origem:         z.string().max(50).optional().nullable(),
  prioridade:     z.enum(["baixa", "media", "alta"]).optional().default("media"),
  valorNegociado: z.union([z.number(), z.string()]).optional().nullable()
                    .transform(v => (v !== null && v !== undefined && v !== "" ? parseFloat(String(v)) : null)),
  proximaAcao:    z.string().max(500).optional().nullable(),
  retornoAt:      z.string().optional().nullable(),
  observacao:     z.string().max(2000).optional().nullable(),
});

// ── Partners API — CRM (escrita escopada por franquia) ────────────────────

export const CRM_ETAPAS = ["novo_lead", "primeiro_contato", "qualificado", "reuniao_agendada", "apresentacao", "proposta", "negociacao", "fechado"] as const;
export const CRM_SITUACOES = ["ativo", "vendido", "perdido", "pausado"] as const;

export const partnerCriarLeadSchema = z.object({
  empresa:        z.string().min(1, "Nome da empresa obrigatório.").max(200),
  contato:        z.string().max(150).optional().nullable(),
  email:          emailField,
  telefone:       telField,
  whatsapp:       telField,
  cidade:         z.string().max(100).optional().nullable(),
  uf:             z.string().max(2).optional().nullable(),
  setor:          z.string().max(100).optional().nullable(),
  prioridade:     z.enum(["baixa", "media", "alta"]).optional().default("media"),
  anotacao:       z.string().max(2000).optional().nullable(),
});

export const partnerAtualizarLeadSchema = z.object({
  etapa:          z.enum(CRM_ETAPAS).optional(),
  situacao:       z.enum(CRM_SITUACOES).optional(),
  proximaAcao:    z.string().max(500).optional().nullable(),
  valorNegociado: z.union([z.number(), z.string()]).optional().nullable()
                    .transform(v => (v !== null && v !== undefined && v !== "" ? parseFloat(String(v)) : null)),
  anotacao:       z.string().max(2000).optional().nullable(),
});

// ── Partners API — CRM de Franquias (leitura + escrita, escopo de rede) ───
// Diferente do CRM acima: FranquiaLead não pertence a nenhuma franquia
// específica (é a franqueadora vendendo novas unidades), então o token que
// acessa isso é de nível rede (franchiseId null em partner_api_tokens),
// não amarrado a uma unidade. Ver lib/crm/franquia-pipeline.ts pro pipeline.

export const FRANQUIA_LEAD_ETAPAS = ["novo_lead", "primeiro_contato", "apresentacao", "due_diligence", "proposta", "cadastro_recebido", "contrato_enviado", "fechado"] as const;
export const FRANQUIA_LEAD_SITUACOES = ["ativo", "vendido", "perdido"] as const;

export const partnerAtualizarFranquiaLeadSchema = z.object({
  etapa:        z.enum(FRANQUIA_LEAD_ETAPAS).optional(),
  situacao:     z.enum(FRANQUIA_LEAD_SITUACOES).optional(),
  proximaAcao:  z.string().max(500).optional().nullable(),
  anotacao:     z.string().max(2000).optional().nullable(),
  // Marca que houve contato de verdade agora (some registros nunca tiveram
  // ultimoContato preenchido — é o dado real que motivou essa integração).
  contatoRealizado: z.boolean().optional().default(false),
});

// ── Partners API — Tráfego Pago (escrita escopada por franquia) ───────────

export const TRAFEGO_PAGO_PLATAFORMAS = ["meta", "google"] as const;
export const TRAFEGO_PAGO_STATUS = ["ativa", "pausada", "encerrada"] as const;

export const partnerCriarCampanhaSchema = z.object({
  plataforma:         z.enum(TRAFEGO_PAGO_PLATAFORMAS),
  nomeCampanha:       z.string().min(1, "Nome da campanha obrigatório.").max(200),
  externalCampaignId: z.string().max(200).optional().nullable(),
  objetivo:           z.string().max(100).optional().nullable(),
  orcamentoDiario:    z.union([z.number(), z.string()]).optional().nullable()
                        .transform(v => (v !== null && v !== undefined && v !== "" ? parseFloat(String(v)) : null)),
  status:             z.enum(TRAFEGO_PAGO_STATUS).optional().default("ativa"),
  dataInicio:         z.string().optional().nullable(),
  dataFim:            z.string().optional().nullable(),
});

export const partnerAtualizarCampanhaSchema = z.object({
  gastoTotal:    z.union([z.number(), z.string()]).optional()
                   .transform(v => (v !== undefined && v !== "" ? parseFloat(String(v)) : undefined)),
  impressoes:    z.union([z.number(), z.string()]).optional()
                   .transform(v => (v !== undefined && v !== "" ? parseInt(String(v), 10) : undefined)),
  cliques:       z.union([z.number(), z.string()]).optional()
                   .transform(v => (v !== undefined && v !== "" ? parseInt(String(v), 10) : undefined)),
  leadsGerados:  z.union([z.number(), z.string()]).optional()
                   .transform(v => (v !== undefined && v !== "" ? parseInt(String(v), 10) : undefined)),
  cpl:           z.union([z.number(), z.string()]).optional().nullable()
                   .transform(v => (v !== null && v !== undefined && v !== "" ? parseFloat(String(v)) : v === null ? null : undefined)),
  roas:          z.union([z.number(), z.string()]).optional().nullable()
                   .transform(v => (v !== null && v !== undefined && v !== "" ? parseFloat(String(v)) : v === null ? null : undefined)),
  status:        z.enum(TRAFEGO_PAGO_STATUS).optional(),
  dataFim:       z.string().optional().nullable(),
});

// ── Partners API — Recrutamento (escrita escopada por franquia) ───────────

export const partnerCriarVagaSchema = z.object({
  titulo:         z.string().min(1, "Título da vaga obrigatório.").max(200),
  funcao:         z.string().max(150).optional().nullable(),
  area:           z.string().max(150).optional().nullable(),
  descricao:      z.string().max(5000).optional().nullable(),
  requisitos:     z.string().max(5000).optional().nullable(),
  beneficios:     z.string().max(2000).optional().nullable(),
  modalidade:     z.string().max(50).optional().nullable(),
  bolsa:          z.union([z.number(), z.string()])
                    .transform(v => parseFloat(String(v)))
                    .refine(v => Number.isFinite(v) && v >= 0, { message: "Bolsa deve ser um número válido." }),
  auxTransporte:  z.union([z.number(), z.string()]).optional().nullable()
                    .transform(v => (v !== null && v !== undefined && v !== "" ? parseFloat(String(v)) : null)),
  cargaHoraria:   z.union([z.number(), z.string()]).optional().nullable()
                    .transform(v => (v !== null && v !== undefined && v !== "" ? parseInt(String(v), 10) : null)),
  chDiaria:       z.union([z.number(), z.string()]).optional().nullable()
                    .transform(v => (v !== null && v !== undefined && v !== "" ? parseInt(String(v), 10) : null)),
  horario:        z.string().max(100).optional().nullable(),
  diasSemana:     z.string().max(100).optional().nullable(),
  cidade:         z.string().max(100).optional().nullable(),
  uf:             z.string().max(2).optional().nullable(),
  discDesejado:   z.string().max(50).optional().nullable(),
  nivel:          z.string().max(50).optional().nullable(),
  cursoRequerido: z.string().max(150).optional().nullable(),
  companyId:      z.string().min(1, "companyId obrigatório."),
});

export const partnerCriarApplicationSchema = z.object({
  studentId: z.string().min(1, "studentId obrigatório."),
  vacancyId: z.string().min(1, "vacancyId obrigatório."),
});

// ── Helper de resposta de erro ────────────────────────────────────────────

export function zodError(error: z.ZodError): { error: string } {
  const messages = error.issues
    .map((e) => `${e.path.length ? e.path.join(".") + ": " : ""}${e.message}`)
    .join("; ");
  return { error: `Dados inválidos: ${messages}` };
}
