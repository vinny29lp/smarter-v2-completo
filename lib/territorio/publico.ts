/**
 * Visão PÚBLICA (somente leitura) do território para o agente de vendas externo (Alizo).
 * Puro: sem "@/", testável. Só mostra o que ajuda a negociar (disponibilidade, vagas, mercado).
 * Nunca expõe nomes de franqueados, leads, contatos, valores, LTV nem estimativas financeiras.
 */
import type { SituacaoTerritorio } from "./capacidade";

export const ROTULO_SITUACAO: Record<SituacaoTerritorio, string> = {
  LIVRE: "Disponível",
  PARCIAL: "Parcialmente ocupada",
  LOTADO: "Indisponível",
  SEM_DADOS: "Sem dados",
};

export interface MunicipioPublico {
  codigoIbge: string; nome: string; uf: string; populacao: number | null; empresas: number | null;
  potencial: "ALTO" | "MEDIO" | "BAIXO"; capacidade: number; ocupadas: number; vagas: number;
  situacao: SituacaoTerritorio; disponibilidade: string;
}

export function disponibilidade(situacao: SituacaoTerritorio, vagas: number): string {
  if (situacao === "PARCIAL") return `${ROTULO_SITUACAO.PARCIAL}: ${vagas} vaga${vagas === 1 ? "" : "s"} livre${vagas === 1 ? "" : "s"}`;
  if (situacao === "LIVRE") return `${ROTULO_SITUACAO.LIVRE}: ${vagas} vaga${vagas === 1 ? "" : "s"} livre${vagas === 1 ? "" : "s"}`;
  return ROTULO_SITUACAO[situacao];
}

/** Reduz a linha interna do município ao que é público. */
export function municipioPublico(l: { codigoIbge: string; nome: string; uf: string; populacao: number | null; empresas: number | null; potencial: "ALTO" | "MEDIO" | "BAIXO"; capacidade: number; ocupadas: number; vagas: number; situacao: SituacaoTerritorio }): MunicipioPublico {
  return {
    codigoIbge: l.codigoIbge, nome: l.nome, uf: l.uf, populacao: l.populacao, empresas: l.empresas, potencial: l.potencial,
    capacidade: l.capacidade, ocupadas: l.ocupadas, vagas: l.vagas, situacao: l.situacao, disponibilidade: disponibilidade(l.situacao, l.vagas),
  };
}

export type StatusBairroPublico = "DISPONIVEL" | "OCUPADO" | "RESERVADO" | "SEM_VAGA";
const ROTULO_BAIRRO: Record<string, string> = { DISPONIVEL: "Disponível", OCUPADA: "Ocupado", RESERVADA: "Reservado (em negociação)", SEM_VAGA: "Sem vaga (cidade lotada)" };

/** Bairro/distrito sem o nome de quem ocupa. */
export function bairroPublico(s: { id: string; nome: string; tipo: string; populacao: number | null; pctDaCidade: number | null; status: string }) {
  return { id: s.id, nome: s.nome, tipo: s.tipo, populacao: s.populacao, pctDaCidade: s.pctDaCidade, status: s.status, rotulo: ROTULO_BAIRRO[s.status] ?? s.status };
}

/** Ficha do município para negociar: conta ocupações por tipo, sem identificar ninguém. */
export function fichaPublica(f: { ocupacoes: { tipo: string }[]; subareas: Parameters<typeof bairroPublico>[0][]; subareasTipo: string | null } & Parameters<typeof municipioPublico>[0]) {
  return {
    ...municipioPublico(f),
    unidadesAtivas: f.ocupacoes.filter((o) => o.tipo !== "RESERVADA").length,
    reservasEmNegociacao: f.ocupacoes.filter((o) => o.tipo === "RESERVADA").length,
    subareasTipo: f.subareasTipo,
    bairros: f.subareas.map(bairroPublico),
  };
}
