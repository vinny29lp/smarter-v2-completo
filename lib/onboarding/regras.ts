/**
 * Regras puras do onboarding guiado da Lia e da região de atuação (sem "@/", testável no vitest).
 * O assistente só libera o sistema quando TODOS os passos obrigatórios estiverem concluídos.
 */
export interface Regiao { cidade: string; uf?: string; bairro?: string }

const limpa = (s: unknown, n = 80) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Normaliza o que vem do formulário/JSON: remove vazios e duplicados (cidade+bairro), máx. 12. */
export function normalizarRegioes(entrada: unknown): Regiao[] {
  if (!Array.isArray(entrada)) return [];
  const vistos = new Set<string>();
  const out: Regiao[] = [];
  for (const r of entrada) {
    const cidade = limpa((r as any)?.cidade);
    if (!cidade) continue;
    const bairro = limpa((r as any)?.bairro);
    const uf = limpa((r as any)?.uf, 2).toUpperCase();
    const chave = `${cidade}|${bairro}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push({ cidade, ...(uf ? { uf } : {}), ...(bairro ? { bairro } : {}) });
    if (out.length >= 12) break;
  }
  return out;
}

/** Texto para a Alizo/Google Maps: "Icaraí, Niterói - RJ" ou "Niterói - RJ". */
export function regiaoComoTexto(r: Regiao, ufPadrao?: string | null): string {
  const uf = r.uf || ufPadrao || "";
  return `${r.bairro ? r.bairro + ", " : ""}${r.cidade}${uf ? " - " + uf : ""}`;
}

/** Rotaciona as regiões dia a dia (cada região é prospectada em seu dia). */
export function regiaoDoDia(regioes: Regiao[], agora: Date): Regiao | null {
  if (regioes.length === 0) return null;
  const dia = Math.floor(agora.getTime() / 86_400_000);
  return regioes[dia % regioes.length];
}

// ───────────── Passos do assistente (treinamento completo) ─────────────
export type PassoId =
  | "compromisso" | "dados_unidade" | "regiao" | "tour_hoje"
  | "pratica_empresa" | "pratica_crm" | "pratica_vaga" | "pratica_estudante" | "pratica_processo" | "pratica_contrato"
  | "tour_assinaturas" | "tour_instituicoes" | "tour_financeiro" | "tour_trilha" | "tour_equipe" | "tour_lia"
  | "limpeza" | "abrir_mes" | "prospeccao";

export type TipoPasso = "automatico" | "manual" | "pratica";

export interface Passo {
  id: PassoId; titulo: string; lia: string; obrigatorio: boolean;
  /** automatico = calculado pelos dados; manual = o franqueado confirma (na tela, quando é um tour); pratica = a Lia confere no banco que ele fez */
  tipo: TipoPasso;
  acao?: { rotulo: string; href: string };
  /** Como usar a tela (mostrado pelo coach da Lia enquanto ele está nela). */
  como?: string[];
  /** O que ele precisa fazer (prática) — a Lia confere no sistema. */
  tarefa?: string;
}

export const MINUTOS_TREINAMENTO = 20;
export const AVISO_LIBERACAO = "O sistema só é liberado quando você concluir o treinamento completo. Tudo o que criar no treino eu apago no final.";

export const PASSOS: Passo[] = [
  { id: "compromisso", tipo: "manual", obrigatorio: true, titulo: `Separe ${MINUTOS_TREINAMENTO} minutos para o treinamento`,
    lia: `Oi! Eu sou a Lia. Antes de tudo: separe ${MINUTOS_TREINAMENTO} minutos sem interrupções. Vou te mostrar o sistema inteiro, tela por tela, e pedir para você usar de verdade (cadastrar uma empresa, uma vaga, um estudante, um contrato de teste). ${AVISO_LIBERACAO}` },
  { id: "dados_unidade", tipo: "automatico", obrigatorio: true, titulo: "Dados da sua unidade",
    lia: "Confira o endereço, o WhatsApp e o telefone da unidade. Eles aparecem nos e-mails e contratos e a Lia usa para falar em seu nome.",
    acao: { rotulo: "Completar dados da unidade", href: "/dashboard/configuracoes" } },
  { id: "regiao", tipo: "automatico", obrigatorio: true, titulo: "Região de atuação definida",
    lia: "A Smarter define as cidades e bairros em que a sua unidade atua. O Sales (Victor) prospecta SOMENTE nessa região. Se estiver vazia, fale com a Smarter." },
  { id: "tour_hoje", tipo: "manual", obrigatorio: true, titulo: "Tela Hoje: seu painel diário",
    lia: "Esta é a tela que você abre todo dia de manhã. Ela mostra o que fazer primeiro, em ordem de prioridade.",
    como: ["Os cartões do topo resumem empresas, vagas, contratos e cobranças que precisam de você.", "Cada item tem um botão que leva direto para a tela certa.", "Regra de ouro: comece sempre pelo que está em vermelho e siga a ordem."],
    acao: { rotulo: "Abrir a tela Hoje", href: "/dashboard/hoje" } },
  { id: "pratica_empresa", tipo: "pratica", obrigatorio: true, titulo: "Empresas: cadastre uma empresa de teste",
    lia: "Tudo começa por uma empresa. Aqui você cadastra, acompanha e copia o link da apresentação comercial para mandar por WhatsApp.",
    como: ["Clique em Nova empresa e preencha nome, CNPJ (pode ser fictício no treino), responsável e contato.", "Use o SEU e-mail e o SEU WhatsApp como contato, para nenhuma empresa real receber nada.", "Depois de salvar, abra a empresa e veja o link da apresentação comercial."],
    tarefa: "Cadastre uma empresa chamada “Empresa Treino” com o seu e-mail.",
    acao: { rotulo: "Abrir Empresas", href: "/dashboard/empresas" } },
  { id: "pratica_crm", tipo: "pratica", obrigatorio: true, titulo: "CRM: crie um lead e mova no funil",
    lia: "O CRM é o funil de vendas da sua unidade. O Sales traz empresas da região e envia o primeiro e-mail; o contato humano (ligar, WhatsApp) é seu.",
    como: ["Clique em Novo lead e preencha a empresa e o contato.", "Arraste o cartão entre as colunas conforme a conversa avança (novo lead → contato → reunião → proposta → fechado).", "Registre uma anotação e uma data de retorno: a Lia te lembra."],
    tarefa: "Crie um lead “Lead Treino” e mova o cartão para outra etapa.",
    acao: { rotulo: "Abrir CRM", href: "/dashboard/crm" } },
  { id: "pratica_vaga", tipo: "pratica", obrigatorio: true, titulo: "Vagas: abra uma vaga para a empresa de teste",
    lia: "Quando a empresa aceita, você abre a vaga. A Lia publica o link, e chama os candidatos da região por e-mail.",
    como: ["Clique em Nova vaga e escolha a empresa de teste.", "Informe título, curso, bolsa e horário.", "Com a vaga aberta, o link público fica pronto para divulgar."],
    tarefa: "Abra uma vaga de teste para a “Empresa Treino”.",
    acao: { rotulo: "Abrir Vagas", href: "/dashboard/vagas" } },
  { id: "pratica_estudante", tipo: "pratica", obrigatorio: true, titulo: "Estudantes: cadastre um estudante de teste",
    lia: "Aqui ficam todos os candidatos e estagiários. Você cadastra, importa ou recebe pelo link público da vaga.",
    como: ["Clique em Novo estudante e preencha nome, curso, instituição e contato (use o seu e-mail).", "O perfil guarda currículo, DISC e histórico de vagas.", "Estudantes disponíveis da região recebem convites da Lia automaticamente."],
    tarefa: "Cadastre um estudante chamado “Estudante Treino”.",
    acao: { rotulo: "Abrir Estudantes", href: "/dashboard/estudantes" } },
  { id: "pratica_processo", tipo: "pratica", obrigatorio: true, titulo: "Processos seletivos: coloque o estudante na vaga",
    lia: "O processo seletivo é o quadro das candidaturas: inscrito, triagem, entrevista, aprovado. Você move o cartão conforme avança.",
    como: ["Abra a vaga de teste e adicione o estudante de teste como candidato.", "No quadro de Processos Seletivos, arraste o candidato entre as etapas.", "Ao aprovar, o próximo passo é gerar o contrato."],
    tarefa: "Adicione o “Estudante Treino” como candidato da vaga de teste.",
    acao: { rotulo: "Abrir Processos Seletivos", href: "/dashboard/processos" } },
  { id: "pratica_contrato", tipo: "pratica", obrigatorio: true, titulo: "Contratos: gere um contrato de teste (sem enviar)",
    lia: "Depois da seleção nasce o TCE (termo de compromisso). A Lia cobra assinaturas, avaliações semestrais e renovações por você.",
    como: ["Clique em Novo contrato e escolha a empresa e o estudante de teste.", "Informe valores: lembre-se que o mínimo é R$ 13,00 por contrato (seguro).", "NO TREINO NÃO ENVIE para assinatura: só crie e veja o contrato e o PDF."],
    tarefa: "Crie um contrato entre a “Empresa Treino” e o “Estudante Treino” e não envie para assinatura.",
    acao: { rotulo: "Abrir Contratos", href: "/dashboard/contratos" } },
  { id: "tour_assinaturas", tipo: "manual", obrigatorio: true, titulo: "Assinaturas: acompanhe quem já assinou",
    lia: "Todo documento enviado para assinatura digital aparece aqui, com o status de cada pessoa.",
    como: ["Veja quem já assinou e quem está pendente.", "A Lia cobra os pendentes automaticamente, mas você pode reenviar quando quiser."],
    acao: { rotulo: "Abrir Assinaturas", href: "/dashboard/assinaturas" } },
  { id: "tour_instituicoes", tipo: "manual", obrigatorio: true, titulo: "Instituições de ensino (IES)",
    lia: "Estágio exige convênio com a faculdade. Aqui você cadastra as instituições e acompanha convênios e relatórios semestrais.",
    como: ["Cadastre a instituição do estudante.", "A Lia envia convênios e relatórios semestrais por e-mail para a IES."],
    acao: { rotulo: "Abrir Instituições", href: "/dashboard/instituicoes" } },
  { id: "tour_financeiro", tipo: "manual", obrigatorio: true, titulo: "Financeiro: taxa de gestão e mensalidade",
    lia: "Aqui ficam as cobranças da sua unidade com a Smarter: mensalidade do sistema, R$ 13,00 por estagiário ativo e taxa de gestão dos contratos.",
    como: ["O fechamento acontece todo dia 23 e gera a cobrança do mês seguinte.", "Os boletos aparecem aqui com vencimento e status de pagamento."],
    acao: { rotulo: "Abrir Financeiro", href: "/dashboard/financeiro" } },
  { id: "tour_trilha", tipo: "manual", obrigatorio: true, titulo: "Trilha 30 contratos e Resultados",
    lia: "A Trilha é o seu mapa de metas: do primeiro contrato aos 30. Resultados mostra como a sua unidade está indo.",
    como: ["A Trilha mostra em qual fase você está e o que falta para a próxima.", "Em Resultados você compara metas e entregas do mês."],
    acao: { rotulo: "Abrir a Trilha", href: "/dashboard/trilha" } },
  { id: "tour_equipe", tipo: "manual", obrigatorio: true, titulo: "Equipe e funcionários digitais",
    lia: "Aqui você cadastra sua equipe e vê os funcionários digitais que trabalham com você: eu (Lia, administrativo e RH) e o Victor (Sales, comercial).",
    como: ["Funcionário só vê os módulos que você liberar.", "Em Funcionários digitais você acompanha o que a Lia e o Victor fizeram."],
    acao: { rotulo: "Abrir Equipe", href: "/dashboard/equipe" } },
  { id: "tour_lia", tipo: "manual", obrigatorio: true, titulo: "Fale comigo, a Lia",
    lia: "Eu fico no canto da tela em todas as páginas. Pergunte qualquer coisa: como emitir um contrato, o que fazer hoje, onde fica um relatório.",
    como: ["Clique no ícone da Lia no canto inferior direito.", "Experimente perguntar: “o que eu preciso fazer hoje?”."] },
  { id: "limpeza", tipo: "pratica", obrigatorio: true, titulo: "Fim do treino: a Lia apaga tudo que você criou",
    lia: "Treinamento concluído! Agora eu apago a empresa, o lead, a vaga, o estudante, o processo e o contrato de teste, para a sua unidade começar limpinha.",
    tarefa: "Clique em “Apagar dados de treino” e depois em “Liberar meu sistema”." },
  { id: "abrir_mes", tipo: "automatico", obrigatorio: false, titulo: "Abrir o mês e definir as metas",
    lia: "Todo mês você abre o mês informando suas metas (empresas, leads, contratos, vagas e estudantes) e suas contas a pagar. Assim que você liberar o sistema, eu te levo direto a essa tela para fazer a primeira abertura — leva 2 minutos e é o que mantém o sistema liberado.",
    acao: { rotulo: "Abrir o mês", href: "/dashboard/mes/abrir" } },
  { id: "prospeccao", tipo: "automatico", obrigatorio: false, titulo: "Sales (Victor) conectado e prospectando",
    lia: "Quando a unidade está conectada à Alizo e a região está definida, o Sales começa a buscar empresas sozinho. Esse passo é ativado pela Smarter e não bloqueia o seu acesso." },
];

export interface FatosOnboarding {
  franchise: { endereco?: string | null; cidade?: string | null; uf?: string | null; whatsapp?: string | null; telefone?: string | null; cep?: string | null };
  regioes: Regiao[];
  passosManuais: Record<string, unknown> | null | undefined;
  alizoMapeada: boolean;
  /** O mês atual já foi aberto pela unidade (MonthOpening). */
  mesAberto?: boolean;
}

export interface PassoStatus extends Passo { feito: boolean; detalhe?: string }

export function dadosUnidadeFaltando(f: FatosOnboarding["franchise"]): string[] {
  const falta: string[] = [];
  if (!f.endereco || f.endereco.trim().length < 5) falta.push("endereço");
  if (!f.cep) falta.push("CEP");
  if (!f.cidade || !f.uf) falta.push("cidade/UF");
  if (!(f.whatsapp || f.telefone)) falta.push("WhatsApp ou telefone");
  return falta;
}

export function statusPassos(fatos: FatosOnboarding): { passos: PassoStatus[]; concluido: boolean; feitos: number; total: number } {
  const manual = fatos.passosManuais || {};
  const passos: PassoStatus[] = PASSOS.map(p => {
    let feito = false; let detalhe: string | undefined;
    if (p.id === "dados_unidade") { const falta = dadosUnidadeFaltando(fatos.franchise); feito = falta.length === 0; if (!feito) detalhe = "Falta: " + falta.join(", "); }
    else if (p.id === "regiao") { feito = fatos.regioes.length > 0; if (!feito) detalhe = "Nenhuma região cadastrada ainda."; }
    else if (p.id === "abrir_mes") { feito = !!fatos.mesAberto; if (!feito) detalhe = "Você faz isso logo depois de liberar o sistema."; }
    else if (p.id === "prospeccao") { feito = fatos.alizoMapeada && fatos.regioes.length > 0; if (!feito) detalhe = fatos.alizoMapeada ? "Defina a região." : "Aguardando a conexão da unidade com a Alizo (feita pela Smarter)."; }
    else feito = manual[p.id] === true;
    return { ...p, feito, detalhe };
  });
  const obrig = passos.filter(p => p.obrigatorio);
  return { passos, concluido: obrig.every(p => p.feito), feitos: passos.filter(p => p.feito).length, total: passos.length };
}

/** Passos manuais que o franqueado pode confirmar pela API. */
export const PASSOS_MANUAIS = new Set<string>(PASSOS.filter(p => p.tipo === "manual").map(p => p.id));
/** Passos de prática: só a Lia marca (depois de conferir no banco). */
export const PASSOS_PRATICA = new Set<string>(PASSOS.filter(p => p.tipo === "pratica").map(p => p.id));
/** Chaves do JSON onboardingPassos que não são passos. */
export const CHAVE_TREINO_INICIADO = "treino_iniciado_em";
