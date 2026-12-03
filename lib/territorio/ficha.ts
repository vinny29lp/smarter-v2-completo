import type { StatusSubarea } from "./subareas";

/** Texto da ficha para colar no WhatsApp/e-mail durante a negociação. Função pura. */
export interface FichaTexto {
  nome: string;
  uf: string;
  populacao: number | null;
  empresas: number | null;
  crescimentoPct: number | null;
  capacidade: number;
  vagas: number;
  situacao: string;
  potencial: string;
  estimativa: { empresasQueContratam: number; estagiarios: number; receitaMensal: number; resultadoMensal: number };
  subarea?: { nome: string; tipo: string; populacao: number | null; pctDaCidade: number | null; status: StatusSubarea; quem?: string };
}

const n = (v: number | null | undefined) => (v === null || v === undefined ? "sem dado" : v.toLocaleString("pt-BR"));
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const STATUS_TXT: Record<StatusSubarea, string> = {
  DISPONIVEL: "disponível",
  OCUPADA: "já ocupada por outra unidade",
  RESERVADA: "reservada para outro candidato",
  SEM_VAGA: "sem vaga (o município já atingiu o limite de unidades)",
};
const POT_TXT: Record<string, string> = { ALTO: "alto", MEDIO: "médio", BAIXO: "baixo" };

export function fichaTexto(f: FichaTexto): string {
  const L: string[] = [];
  L.push(`📍 ${f.subarea ? `${f.subarea.nome} (${f.subarea.tipo === "DISTRITO" ? "distrito" : "bairro"}) — ` : ""}${f.nome}/${f.uf}`);
  L.push("");
  if (f.subarea) {
    L.push(`Situação da região: ${STATUS_TXT[f.subarea.status]}${f.subarea.quem ? ` (${f.subarea.quem})` : ""}`);
    L.push(`População do ${f.subarea.tipo === "DISTRITO" ? "distrito" : "bairro"}: ${n(f.subarea.populacao)}${f.subarea.pctDaCidade !== null ? ` (${f.subarea.pctDaCidade.toLocaleString("pt-BR")}% da cidade)` : ""}`);
    L.push("");
  }
  L.push(`Cidade: ${n(f.populacao)} habitantes · ${n(f.empresas)} empresas`);
  if (f.crescimentoPct !== null) L.push(`Crescimento da população: ${f.crescimentoPct.toLocaleString("pt-BR")}% ao ano (2010 a 2022)`);
  L.push(`Cabem ${f.capacidade} unidade(s) · ${f.vagas} vaga(s) livre(s) · potencial ${POT_TXT[f.potencial] ?? f.potencial}`);
  L.push("");
  L.push(`Estimativa por unidade: ~${n(f.estimativa.empresasQueContratam)} empresas contratando, ~${n(f.estimativa.estagiarios)} estagiários, receita ${brl(f.estimativa.receitaMensal)}/mês, resultado bruto ${brl(f.estimativa.resultadoMensal)}/mês.`);
  L.push("Estimativa de exemplo conforme premissas informadas, sem garantia de faturamento, lucro ou retorno. A COF e o contrato prevalecem.");
  L.push("Dados: IBGE (Censo 2022, CEMPRE).");
  return L.join("\n");
}
