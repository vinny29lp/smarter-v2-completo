/**
 * Score do lead de franquia (0 a 100) e temperatura. Funções puras.
 * Cada ponto tem um motivo legível, mostrado ao SDR.
 * Referência de investimento (COF 07/2026): Home Office R$ 27,3 mil a 42,5 mil;
 * Escritório R$ 60 mil a 93 mil. Por isso "até R$ 15 mil" pesa contra.
 */
export type CapitalFaixa = "ate_15k" | "15k_30k" | "30k_60k" | "acima_60k" | "nao_sei";
export type PrazoFaixa = "ate_30d" | "ate_90d" | "ate_180d" | "sem_prazo";
export type PerfilLead = "empreendedor" | "ja_tem_empresa" | "ex_funcionario" | "investidor" | "outro";

export interface Qualificacao {
  capital?: CapitalFaixa;
  prazo?: PrazoFaixa;
  perfil?: PerfilLead;
  dedicacao?: "integral" | "parcial";
}

export const CAPITAL_LABEL: Record<CapitalFaixa, string> = {
  ate_15k: "Até R$ 15 mil",
  "15k_30k": "R$ 15 a 30 mil",
  "30k_60k": "R$ 30 a 60 mil",
  acima_60k: "Acima de R$ 60 mil",
  nao_sei: "Ainda não sabe",
};
export const PRAZO_LABEL: Record<PrazoFaixa, string> = {
  ate_30d: "Em até 30 dias",
  ate_90d: "Em até 3 meses",
  ate_180d: "Em até 6 meses",
  sem_prazo: "Sem prazo definido",
};
export const PERFIL_LABEL: Record<PerfilLead, string> = {
  empreendedor: "Já empreende",
  ja_tem_empresa: "Tem empresa",
  ex_funcionario: "Vem de emprego CLT",
  investidor: "Investidor",
  outro: "Outro",
};

export interface EntradaScore {
  temTelefone: boolean;
  temEmail: boolean;
  localResolvido: boolean;
  /** vagas livres de unidade no município; null = não sabe */
  vagasNaCidade: number | null;
  origem?: string | null;
  optIn: boolean;
  qualificacao?: Qualificacao | null;
  apresentacaoAberta?: boolean;
  cofBaixada?: boolean;
  visualizacoes?: number;
}

export type Temperatura = "QUENTE" | "MORNO" | "FRIO";

export interface ResultadoScore {
  score: number;
  temperatura: Temperatura;
  motivos: string[];
}

const PESO_ORIGEM: Record<string, number> = { indicacao: 15, evento: 10, organico: 10, whatsapp_sales: 10, meta_ads: 5, trafego_pago: 5, manual: 5 };

export function calcularScore(e: EntradaScore): ResultadoScore {
  if (!e.optIn) return { score: 0, temperatura: "FRIO", motivos: ["Sem consentimento para contato"] };
  const motivos: string[] = [];
  let s = 0;
  const add = (pts: number, motivo: string) => {
    s += pts;
    motivos.push(`${pts > 0 ? "+" : ""}${pts} ${motivo}`);
  };

  if (e.temTelefone) add(10, "tem telefone");
  if (e.temEmail) add(5, "tem e-mail");
  if (e.localResolvido) add(5, "cidade identificada");
  if (e.vagasNaCidade !== null) {
    if (e.vagasNaCidade > 0) add(15, "há vaga de unidade na cidade");
    else add(-25, "cidade sem vaga de unidade");
  }
  const po = PESO_ORIGEM[e.origem || ""];
  if (po) add(po, `origem ${e.origem}`);

  const q = e.qualificacao;
  if (q?.capital === "ate_15k") add(-15, "capital abaixo do investimento");
  else if (q?.capital === "15k_30k") add(5, "capital no limite do modelo Home");
  else if (q?.capital === "30k_60k") add(20, "capital compatível");
  else if (q?.capital === "acima_60k") add(25, "capital folgado");
  if (q?.prazo === "ate_30d") add(15, "quer começar em até 30 dias");
  else if (q?.prazo === "ate_90d") add(10, "quer começar em até 3 meses");
  else if (q?.prazo === "ate_180d") add(5, "quer começar em até 6 meses");
  if (q?.perfil === "empreendedor" || q?.perfil === "ja_tem_empresa") add(5, "perfil empreendedor");
  if (q?.dedicacao === "integral") add(5, "dedicação integral");

  if (e.apresentacaoAberta) add(10, "abriu a apresentação");
  if (e.cofBaixada) add(15, "baixou a COF");
  if ((e.visualizacoes ?? 0) >= 2) add(5, "voltou a ver a apresentação");

  const score = Math.max(0, Math.min(100, s));
  const temperatura: Temperatura = score >= 60 ? "QUENTE" : score >= 35 ? "MORNO" : "FRIO";
  return { score, temperatura, motivos };
}

/** O lead está pronto para virar "Qualificado"? Precisa de capital compatível e de região com vaga. */
export function podeQualificar(q: Qualificacao | null | undefined, vagasNaCidade: number | null): { ok: boolean; motivo?: string } {
  if (!q?.capital || q.capital === "nao_sei") return { ok: false, motivo: "Falta confirmar o capital disponível." };
  if (q.capital === "ate_15k") return { ok: false, motivo: "O capital informado está abaixo do investimento do modelo." };
  if (vagasNaCidade === 0) return { ok: false, motivo: "A cidade já está sem vaga de unidade. Ofereça uma região vizinha." };
  if (!q.prazo) return { ok: false, motivo: "Falta saber em quanto tempo ele quer começar." };
  return { ok: true };
}
