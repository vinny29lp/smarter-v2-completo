/** Regras puras do acompanhamento de implantação de uma unidade nova (testável sem banco). */
export interface FatosImplantacao {
  contratoAssinadoEm: Date | null;
  manualEnviadoEm: Date | null;
  primeiroAcessoEm: Date | null;
  universidade: { feitos: number; total: number; concluido: boolean } | null;
  provaTentativas: number;
  provaAprovadaEm: Date | null;
  treinoIniciadoEm: Date | null;
  passos: { id: string; titulo: string; tipo: string; obrigatorio: boolean; feito: boolean }[];
  liberadoEm: Date | null;
  mesAberto: boolean;
}

export interface Etapa { id: string; titulo: string; feito: boolean; detalhe?: string }
export interface Marco { id: string; texto: string }

const data = (d: Date | null) => (d ? d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : undefined);

export function montarEtapas(f: FatosImplantacao): Etapa[] {
  const sistema = f.passos.filter(p => p.obrigatorio);
  const feitos = sistema.filter(p => p.feito).length;
  const atual = sistema.find(p => !p.feito);
  const u = f.universidade;
  // Aprovar na prova pressupõe os módulos concluídos, mesmo se a consulta à Universidade falhar.
  const uniOk = !!u?.concluido || !!f.provaAprovadaEm;
  return [
    { id: "contrato", titulo: "Contrato assinado", feito: !!f.contratoAssinadoEm, detalhe: data(f.contratoAssinadoEm) },
    { id: "email", titulo: "E-mail de boas-vindas com o acesso", feito: !!f.manualEnviadoEm, detalhe: data(f.manualEnviadoEm) || "não registrado como enviado" },
    { id: "acesso", titulo: "Primeiro acesso ao sistema", feito: !!f.primeiroAcessoEm, detalhe: data(f.primeiroAcessoEm) },
    { id: "universidade", titulo: "Módulos da Universidade", feito: uniOk, detalhe: u ? `${u.feitos} de ${u.total}` : "progresso indisponível" },
    { id: "prova", titulo: "Prova final", feito: !!f.provaAprovadaEm, detalhe: data(f.provaAprovadaEm) || (f.provaTentativas ? `${f.provaTentativas} tentativa(s) sem aprovação` : undefined) },
    { id: "sistema", titulo: "Treinamento do sistema", feito: !!f.liberadoEm || (sistema.length > 0 && !atual), detalhe: f.liberadoEm ? "concluído" : `${feitos} de ${sistema.length}${f.treinoIniciadoEm && atual ? ` · agora: ${atual.titulo}` : ""}` },
    { id: "liberado", titulo: "Sistema liberado para operar", feito: !!f.liberadoEm, detalhe: data(f.liberadoEm) },
    { id: "mes", titulo: "Primeiro mês aberto", feito: f.mesAberto },
  ];
}

/** Cada avanço vira um marco com identificador estável; o que a Matriz ainda não viu é novidade. */
export function marcos(f: FatosImplantacao): Marco[] {
  const m: Marco[] = [];
  if (f.contratoAssinadoEm) m.push({ id: "contrato", texto: "Assinou o contrato" });
  if (f.manualEnviadoEm) m.push({ id: "email", texto: "Recebeu o e-mail de boas-vindas" });
  if (f.primeiroAcessoEm) m.push({ id: "acesso", texto: "Fez o primeiro acesso ao sistema" });
  const u = f.universidade;
  if (u && u.feitos > 0) m.push({ id: `uni:${u.feitos}`, texto: `Concluiu ${u.feitos} de ${u.total} módulos da Universidade` });
  if (f.provaAprovadaEm) m.push({ id: "prova", texto: "Passou na prova final" });
  else if (f.provaTentativas > 0) m.push({ id: `tentativa:${f.provaTentativas}`, texto: `Fez a prova final e ainda não passou (${f.provaTentativas}ª tentativa)` });
  if (f.treinoIniciadoEm) m.push({ id: "treino", texto: "Começou o treinamento do sistema" });
  for (const p of f.passos) if (p.feito && p.obrigatorio && p.tipo !== "automatico") m.push({ id: `passo:${p.id}`, texto: `Concluiu a etapa “${p.titulo}”` });
  if (f.liberadoEm) m.push({ id: "liberado", texto: "Terminou a trilha: sistema liberado para operar" });
  if (f.mesAberto) m.push({ id: "mes", texto: "Abriu o primeiro mês" });
  return m;
}

export function novidades(vistos: string[], atuais: Marco[]): Marco[] {
  const s = new Set(vistos);
  return atuais.filter(m => !s.has(m.id));
}

/** Texto do aviso: muitas etapas de treinamento de uma vez viram uma linha só. */
export function resumirNovidades(itens: Marco[]): string[] {
  const passos = itens.filter(m => m.id.startsWith("passo:"));
  if (passos.length <= 2) return itens.map(m => m.texto);
  const resumo = `Concluiu ${passos.length} etapas do treinamento do sistema (a mais recente: ${passos[passos.length - 1].texto.replace("Concluiu a etapa ", "")})`;
  const i = itens.indexOf(passos[0]);
  const outros = itens.filter(m => !m.id.startsWith("passo:")).map(m => m.texto);
  outros.splice(i, 0, resumo);
  return outros;
}
