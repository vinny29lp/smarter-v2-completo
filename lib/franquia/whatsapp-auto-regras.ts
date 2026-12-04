/**
 * Regras do WhatsApp automático da Lia para leads de franquia (funções puras, testáveis).
 * Proteção do número: no máximo 6 envios por dia por número conectado, com 1 hora entre eles,
 * só em dia útil e em horário comercial de Brasília.
 */
export const LIMITE_DIARIO_NUMERO = 6;
/** 1 hora entre envios; 5 min de folga para a oscilação do agendador (o cron roda de hora em hora). */
export const INTERVALO_MINIMO_MS = 55 * 60_000;
export const HORA_INICIO_BR = 9;
export const HORA_FIM_BR = 18;
/** Lead que falhou no envio fica de fora por este tempo (não trava a fila). */
export const PAUSA_APOS_FALHA_MS = 3 * 86_400_000;
export const TIPO_ENVIO = "FRANQUIA_WHATSAPP";
export const TIPO_FALHA = "FRANQUIA_WHATSAPP_FALHA";
export const PREFIXO_ALIZO = "alizo:";

/** Brasília é UTC-3 o ano todo (sem horário de verão). */
const emBR = (d: Date) => new Date(d.getTime() - 3 * 3_600_000);
export const horaBR = (d: Date) => emBR(d).getUTCHours();
export const diaSemanaBR = (d: Date) => emBR(d).getUTCDay(); // 0 = domingo

export type MotivoBloqueio = "fim_de_semana" | "fora_do_horario" | "limite_diario" | "intervalo";

export function avaliarEnvio(p: { agora: Date; enviadosHoje: number; ultimoEnvioEm: Date | null }):
  { ok: true } | { ok: false; motivo: MotivoBloqueio } {
  const dia = diaSemanaBR(p.agora);
  if (dia === 0 || dia === 6) return { ok: false, motivo: "fim_de_semana" };
  const h = horaBR(p.agora);
  if (h < HORA_INICIO_BR || h >= HORA_FIM_BR) return { ok: false, motivo: "fora_do_horario" };
  if (p.enviadosHoje >= LIMITE_DIARIO_NUMERO) return { ok: false, motivo: "limite_diario" };
  if (p.ultimoEnvioEm && p.agora.getTime() - p.ultimoEnvioEm.getTime() < INTERVALO_MINIMO_MS) return { ok: false, motivo: "intervalo" };
  return { ok: true };
}

/** Chave de idempotência: o mesmo passo do mesmo lead nunca sai duas vezes na Alizo. */
export const chaveIdempotencia = (leadId: string, passo: number) => `franquia-${leadId}-p${passo}`;

export const externalIdDoLead = (leadId: string) => `franquia:${leadId}`;

/** Erros 4xx (exceto 401/403/429) são do lead (ex.: número inválido); o resto é do canal e interrompe a rodada. */
export function erroEhDoLead(status: number | undefined): boolean {
  return typeof status === "number" && status >= 400 && status < 500 && ![401, 403, 408, 429].includes(status);
}
