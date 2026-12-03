import { chaveNome } from "./vinculo";

export type StatusSubarea = "DISPONIVEL" | "OCUPADA" | "RESERVADA" | "SEM_VAGA";

export interface SubareaLinha {
  id: string;
  nome: string;
  tipo: string;
  populacao: number | null;
  pctDaCidade: number | null;
  status: StatusSubarea;
  quem?: string;
}

/** Status de cada bairro/distrito: ocupado/reservado se alguém o escolheu; sem vaga se a cidade já lotou; senão disponível. */
export function statusDasSubareas(
  subareas: { id: string; nome: string; tipo: string; populacao: number | null }[],
  populacaoCidade: number | null,
  ocupacoes: { bairro: string | null; tipo: string; quem: string }[],
  cidadeLotada: boolean,
): SubareaLinha[] {
  const porBairro = new Map<string, { tipo: string; quem: string }>();
  for (const o of ocupacoes) if (o.bairro) porBairro.set(chaveNome(o.bairro), { tipo: o.tipo, quem: o.quem });
  return subareas.map((s) => {
    const o = porBairro.get(chaveNome(s.nome));
    const status: StatusSubarea = o ? (o.tipo === "RESERVADA" ? "RESERVADA" : "OCUPADA") : cidadeLotada ? "SEM_VAGA" : "DISPONIVEL";
    return {
      id: s.id,
      nome: s.nome,
      tipo: s.tipo,
      populacao: s.populacao,
      pctDaCidade: s.populacao && populacaoCidade ? Math.round((s.populacao / populacaoCidade) * 1000) / 10 : null,
      status,
      quem: o?.quem,
    };
  });
}

