/**
 * Agenda de reuniões de venda de franquia. Funções puras (sem "@/").
 * Horário de Brasília (UTC-3, sem horário de verão). Reunião padrão: 45 min, seg–sex, início entre 9h e 17h.
 */
import { primeiroNome } from "./sdr/mensagens";

export const DURACAO_PADRAO_MIN = 45;
export const FUSO_BR_HORAS = -3;
export const HORA_PRIMEIRA = 9;
export const HORA_ULTIMA = 17;

export type StatusReuniao = "agendada" | "realizada" | "nao_compareceu" | "cancelada" | "remarcada";
export type Formato = "online" | "presencial";

export interface Janela {
  inicio: Date;
  duracaoMin: number;
}

/** Duas janelas se sobrepõem? Encostar (fim == início) não conta. */
export function conflita(a: Janela, b: Janela): boolean {
  const aFim = a.inicio.getTime() + a.duracaoMin * 60_000;
  const bFim = b.inicio.getTime() + b.duracaoMin * 60_000;
  return a.inicio.getTime() < bFim && b.inicio.getTime() < aFim;
}

/** Partes de data/hora em Brasília. */
export function partesBR(d: Date) {
  const x = new Date(d.getTime() + FUSO_BR_HORAS * 3_600_000);
  return { ano: x.getUTCFullYear(), mes: x.getUTCMonth(), dia: x.getUTCDate(), hora: x.getUTCHours(), min: x.getUTCMinutes(), diaSemana: x.getUTCDay() };
}
/** Data local de Brasília (aaaa-mm-dd), usada para agrupar por dia. */
export function diaBR(d: Date): string {
  const p = partesBR(d);
  return `${p.ano}-${String(p.mes + 1).padStart(2, "0")}-${String(p.dia).padStart(2, "0")}`;
}
function noHorarioBR(ano: number, mes: number, dia: number, hora: number): Date {
  return new Date(Date.UTC(ano, mes, dia, hora - FUSO_BR_HORAS, 0, 0));
}

/** Próximos horários livres (início em hora cheia, dias úteis, 9h–17h), com antecedência mínima. */
export function sugerirHorarios(
  ocupados: Janela[], agora: Date, opts: { quantidade?: number; antecedenciaH?: number; duracaoMin?: number; dias?: number } = {},
): Date[] {
  const n = opts.quantidade ?? 6;
  const dur = opts.duracaoMin ?? DURACAO_PADRAO_MIN;
  const minimo = agora.getTime() + (opts.antecedenciaH ?? 2) * 3_600_000;
  const p0 = partesBR(agora);
  const out: Date[] = [];
  for (let i = 0; i < (opts.dias ?? 14) && out.length < n; i++) {
    const ref = new Date(Date.UTC(p0.ano, p0.mes, p0.dia + i, 12));
    const dow = ref.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    for (let h = HORA_PRIMEIRA; h <= HORA_ULTIMA && out.length < n; h++) {
      const inicio = noHorarioBR(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate(), h);
      if (inicio.getTime() < minimo) continue;
      if (ocupados.some((o) => conflita({ inicio, duracaoMin: dur }, o))) continue;
      out.push(inicio);
    }
  }
  return out;
}

export interface ReuniaoLembrete {
  id: string;
  status: string;
  inicio: Date;
  lembrete24hEm: Date | null;
  lembrete2hEm: Date | null;
}
export type TipoLembrete = "lembrete_24h" | "lembrete_2h";

/** Qual lembrete está devido agora (só reunião agendada, ainda não enviado). O de 2h tem prioridade quando já passou da hora do de 24h. */
export function lembreteDevido(r: ReuniaoLembrete, agora: Date): TipoLembrete | null {
  if (r.status !== "agendada") return null;
  const falta = r.inicio.getTime() - agora.getTime();
  if (falta <= 0) return null;
  if (falta <= 2 * 3_600_000) return r.lembrete2hEm ? null : "lembrete_2h";
  if (falta <= 24 * 3_600_000) return r.lembrete24hEm ? null : "lembrete_24h";
  return null;
}

export type TipoMensagemReuniao = "confirmacao" | "lembrete_24h" | "lembrete_2h" | "nao_compareceu";

const quandoTxt = (d: Date) => {
  const p = partesBR(d);
  const dia = d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit" });
  return `${dia} às ${String(p.hora).padStart(2, "0")}h${p.min ? String(p.min).padStart(2, "0") : ""}`;
};

/** Texto de WhatsApp para a reunião. Sem promessa de resultado. */
export function mensagemReuniao(tipo: TipoMensagemReuniao, c: { nome: string; inicio: Date; formato: string; link?: string | null }): string {
  const n = primeiroNome(c.nome);
  const onde = c.formato === "presencial" ? "presencial" : c.link ? `online, neste link: ${c.link}` : "online (o link segue por aqui)";
  switch (tipo) {
    case "confirmacao":
      return `Oi, ${n}! Nossa conversa sobre a franquia Smarter está marcada para ${quandoTxt(c.inicio)}, ${onde}. Dura cerca de ${DURACAO_PADRAO_MIN} minutos. Pode confirmar presença respondendo aqui?`;
    case "lembrete_24h":
      return `Oi, ${n}! Lembrando da nossa conversa amanhã, ${quandoTxt(c.inicio)}, ${onde}. Se precisar remarcar, é só avisar.`;
    case "lembrete_2h":
      return `Oi, ${n}! Daqui a pouco, às ${String(partesBR(c.inicio).hora).padStart(2, "0")}h${partesBR(c.inicio).min ? String(partesBR(c.inicio).min).padStart(2, "0") : ""}, temos nossa conversa. ${c.formato === "presencial" ? "Te espero." : c.link ? `Link: ${c.link}` : "O link segue por aqui."}`;
    case "nao_compareceu":
      return `Oi, ${n}! Não conseguimos nos falar no horário combinado. Sem problema, acontece. Quer que eu remarque? Me diga o melhor dia e horário.`;
  }
}

export interface ItemAgenda {
  id: string;
  inicio: Date;
  status: string;
}
/** Agrupa por dia de Brasília, em ordem cronológica. */
export function agruparPorDia<T extends ItemAgenda>(itens: T[]): Array<{ dia: string; itens: T[] }> {
  const m = new Map<string, T[]>();
  for (const i of [...itens].sort((a, b) => a.inicio.getTime() - b.inicio.getTime())) {
    const k = diaBR(i.inicio);
    m.set(k, [...(m.get(k) ?? []), i]);
  }
  return [...m.entries()].map(([dia, itens]) => ({ dia, itens }));
}

/** Comparecimento = realizadas / (realizadas + faltas). Null quando ainda não há base. */
export function taxaComparecimento(realizadas: number, faltas: number): number | null {
  const t = realizadas + faltas;
  return t === 0 ? null : Math.round((realizadas / t) * 100);
}
