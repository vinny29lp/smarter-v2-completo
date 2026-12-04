/**
 * Cadências do SDR de franquias. Funções puras.
 *  NOVO    — lead que acabou de chegar: contato imediato e ritmo curto.
 *  RESGATE — lead parado há mais de 7 dias (ex.: estoque importado): ritmo mais espaçado.
 * Cada passo diz o canal e qual mensagem usar. Passos não ocorrem em sábado/domingo.
 */
export type Canal = "whatsapp" | "email" | "ligacao";
export type TipoCadencia = "NOVO" | "RESGATE";

export interface Passo {
  /** 1, 2, 3… */
  n: number;
  /** dias depois do passo anterior (no passo 1: 0 = agora) */
  diasDepois: number;
  canal: Canal;
  /** chave da mensagem (ver mensagens.ts) ou do template de e-mail */
  chave: string;
  descricao: string;
}

export const CADENCIAS: Record<TipoCadencia, Passo[]> = {
  NOVO: [
    { n: 1, diasDepois: 0, canal: "whatsapp", chave: "abertura", descricao: "Primeiro contato no WhatsApp" },
    { n: 2, diasDepois: 1, canal: "email", chave: "sdr_abertura", descricao: "E-mail de apresentação" },
    { n: 3, diasDepois: 2, canal: "whatsapp", chave: "mercado_regiao", descricao: "Dados da região dele" },
    { n: 4, diasDepois: 2, canal: "ligacao", chave: "ligacao", descricao: "Ligação para qualificar" },
    { n: 5, diasDepois: 3, canal: "whatsapp", chave: "convite_reuniao", descricao: "Convite para a reunião" },
    { n: 6, diasDepois: 4, canal: "email", chave: "sdr_followup", descricao: "E-mail de acompanhamento" },
    { n: 7, diasDepois: 7, canal: "whatsapp", chave: "encerramento", descricao: "Última tentativa" },
  ],
  RESGATE: [
    { n: 1, diasDepois: 0, canal: "whatsapp", chave: "resgate_abertura", descricao: "Retomada no WhatsApp" },
    { n: 2, diasDepois: 3, canal: "email", chave: "sdr_resgate", descricao: "E-mail de retomada" },
    { n: 3, diasDepois: 4, canal: "whatsapp", chave: "resgate_regiao", descricao: "Dados da região dele" },
    { n: 4, diasDepois: 7, canal: "ligacao", chave: "ligacao", descricao: "Ligação para qualificar" },
    { n: 5, diasDepois: 7, canal: "whatsapp", chave: "encerramento", descricao: "Última tentativa" },
  ],
};

/** Lead criado há até 7 dias é NOVO; mais antigo é RESGATE. */
export function escolherCadencia(criadoEm: Date, agora: Date = new Date()): TipoCadencia {
  const dias = (agora.getTime() - criadoEm.getTime()) / 86_400_000;
  return dias <= 7 ? "NOVO" : "RESGATE";
}

export function totalDePassos(tipo: TipoCadencia): number {
  return CADENCIAS[tipo].length;
}

export function passo(tipo: TipoCadencia, n: number): Passo | null {
  return CADENCIAS[tipo].find((p) => p.n === n) ?? null;
}

function diaDaSemana(d: Date): string {
  return d.toLocaleDateString("en-US", { weekday: "short", timeZone: "America/Sao_Paulo" });
}

/** Sábado e domingo passam para segunda-feira. */
export function ajustarDiaUtil(d: Date): Date {
  const r = new Date(d.getTime());
  const dia = diaDaSemana(r);
  if (dia === "Sat") r.setTime(r.getTime() + 2 * 86_400_000);
  else if (dia === "Sun") r.setTime(r.getTime() + 86_400_000);
  return r;
}

/** Quando fazer o passo seguinte ao que acabou de ser concluído. Null se a cadência terminou. */
export function proximoPassoEm(tipo: TipoCadencia, passoConcluido: number, agora: Date = new Date()): Date | null {
  const prox = passo(tipo, passoConcluido + 1);
  if (!prox) return null;
  return ajustarDiaUtil(new Date(agora.getTime() + prox.diasDepois * 86_400_000));
}

export interface EstadoCadencia {
  situacao: string;
  optIn: boolean;
  cadenciaPausada: boolean;
  cadenciaTipo: string | null;
  cadenciaPasso: number;
  cadenciaProximoEm: Date | null;
  criadoEm: Date;
}

export interface Devido {
  tipo: TipoCadencia;
  passo: Passo;
  /** true quando é o primeiro contato da cadência */
  inicio: boolean;
  /** horas de atraso em relação ao previsto (0 se é início) */
  atrasoHoras: number;
}

/** O que este lead precisa agora? Null se nada (pausado, encerrado, sem consentimento ou ainda não é a hora). */
export function devidoAgora(e: EstadoCadencia, agora: Date = new Date()): Devido | null {
  if (e.situacao !== "ativo" || !e.optIn || e.cadenciaPausada) return null;
  if (e.cadenciaPasso === 0) {
    const tipo = escolherCadencia(e.criadoEm, agora);
    return { tipo, passo: CADENCIAS[tipo][0], inicio: true, atrasoHoras: 0 };
  }
  const tipo = (e.cadenciaTipo === "NOVO" || e.cadenciaTipo === "RESGATE" ? e.cadenciaTipo : null) as TipoCadencia | null;
  if (!tipo) return null;
  const prox = passo(tipo, e.cadenciaPasso + 1);
  if (!prox || !e.cadenciaProximoEm || e.cadenciaProximoEm.getTime() > agora.getTime()) return null;
  return { tipo, passo: prox, inicio: false, atrasoHoras: Math.floor((agora.getTime() - e.cadenciaProximoEm.getTime()) / 3_600_000) };
}

/** Início do dia no horário de Brasília (UTC-3, sem horário de verão). */
export function inicioDoDiaBR(agora: Date = new Date()): Date {
  const t = agora.getTime() - 3 * 3_600_000;
  return new Date(Math.floor(t / 86_400_000) * 86_400_000 + 3 * 3_600_000);
}
