/** Trilha da empresa: do cadastro ao primeiro estagiário. Calculada dos dados existentes, sem tabela própria. */

export interface DadosTrilhaEmpresa {
  pendente?: boolean | null;
  status?: string | null;
  cpsStatus?: string | null;
  temAcesso: boolean;
  vagas: number;
  contratosAtivos: number;
}

export interface EtapaTrilha { chave: string; titulo: string; feita: boolean; dica: string }
export interface TrilhaEmpresa { etapas: EtapaTrilha[]; feitas: number; total: number; percentual: number; proxima: EtapaTrilha | null }

export function trilhaEmpresa(d: DadosTrilhaEmpresa): TrilhaEmpresa {
  const aprovada = d.pendente !== true && (d.status ?? "ATIVA") !== "INATIVA";
  const etapas: EtapaTrilha[] = [
    { chave: "aprovacao", titulo: "Cadastro aprovado", feita: aprovada, dica: "Confira os dados da empresa e clique em “Aprovar Empresa”. O acesso ao portal é criado junto." },
    { chave: "contrato", titulo: "Contrato de gestão assinado", feita: d.cpsStatus === "ASSINADO", dica: "Gere o contrato (CPS) e envie para assinatura eletrônica." },
    { chave: "acesso", titulo: "Acesso ao portal criado", feita: d.temAcesso, dica: "Crie o acesso em “Criar Acesso ao Portal” para a empresa solicitar vagas e acompanhar estagiários." },
    { chave: "vaga", titulo: "Primeira vaga aberta", feita: d.vagas > 0, dica: "Copie o link de solicitação de vaga e envie à empresa, ou abra a vaga por ela." },
    { chave: "estagiario", titulo: "Primeiro estagiário contratado", feita: d.contratosAtivos > 0, dica: "Acompanhe os candidatos da vaga e agende as entrevistas até fechar o contrato." },
  ];
  const feitas = etapas.filter((e) => e.feita).length;
  return { etapas, feitas, total: etapas.length, percentual: Math.round((feitas / etapas.length) * 100), proxima: etapas.find((e) => !e.feita) ?? null };
}
