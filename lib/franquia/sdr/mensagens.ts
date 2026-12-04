/**
 * Mensagens do SDR de franquias. Funções puras.
 * Regras: só dados verificáveis (população e empresas do IBGE, vagas do Território),
 * nenhuma promessa de retorno, prazo de retorno, faturamento ou lucro,
 * e a COF é citada como o documento oficial com todas as condições.
 */
export interface ContextoMensagem {
  nome: string;
  /** nome do município (resolvido) ou o texto que o lead informou */
  cidade?: string | null;
  /** vagas livres de unidade no município; null = não sabe */
  vagas?: number | null;
  populacao?: number | null;
  empresas?: number | null;
}

/** Primeiro nome com inicial maiúscula. A base tem nomes em CAIXA ALTA ou minúsculos. */
export function primeiroNome(nome: string): string {
  const p = nome.trim().split(/\s+/)[0] || "";
  const todoIgual = p === p.toUpperCase() || p === p.toLowerCase();
  return todoIgual ? p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1).toLocaleLowerCase("pt-BR") : p;
}
const primeiro = primeiroNome;

/** Palavras que denotam empresa (razão social/segmento) ou cadastro inválido, não pessoa. */
const PALAVRAS_EMPRESA = new Set([
  "ltda", "ltd", "eireli", "eirelli", "epp", "mei", "me", "sa", "s/a", "ss", "cia", "inc", "llc", "ltda.", "eireli.",
  "comercio", "comércio", "servico", "servicos", "serviço", "serviços", "distribuidora", "industria", "indústria", "industrial",
  "consultoria", "associacao", "associação", "empresa", "grupo", "clinica", "clínica", "escola", "colegio", "colégio",
  "supermercado", "mercado", "farmacia", "farmácia", "construtora", "transportes", "transportadora", "educacao", "educação",
  "tecnologia", "solucoes", "soluções", "engenharia", "imobiliaria", "imobiliária", "academia", "instituto", "fundacao", "fundação",
  "holding", "participacoes", "participações", "negocios", "negócios", "agencia", "agência", "auto", "pecas", "peças",
  "teste", "testes", "apagar", "identificado", "anonimo", "anônimo", "test",
]);

/**
 * Primeiro nome para a saudação, ou "" quando o cadastro parece nome de empresa, teste ou lixo
 * (a mensagem então começa só com "Olá!" em vez de "Olá, Expresso!").
 */
export function nomeParaSaudacao(nome: string | null | undefined): string {
  // Tira o título ("Dr. Marcio" -> "Marcio"): o cumprimento fica com o nome próprio.
  const bruto = (nome || "").trim().replace(/^(dr|dra|sr|sra|prof|profa|eng)\.?\s+/i, "");
  if (bruto.length < 2) return "";
  if (/\d|[&@/_+]|https?:|www\./i.test(bruto)) return "";
  const palavras = bruto.toLocaleLowerCase("pt-BR").split(/\s+/).map((w) => w.replace(/[.,;:()]/g, ""));
  if (palavras.some((w) => PALAVRAS_EMPRESA.has(w))) return "";
  if (palavras.length > 6) return ""; // frase, não nome
  const primeiroToken = palavras[0];
  if (primeiroToken.length < 2 || !/[aeiouáâãéêíóôõú]/.test(primeiroToken)) return ""; // "jfjrj", "ASAD"-like sem vogais
  return primeiroNome(bruto);
}
const mil = (n: number) => n.toLocaleString("pt-BR");

/** Frase sobre a região, só com fatos. Vazia quando não se sabe. */
export function fraseRegiao(c: ContextoMensagem): string {
  if (!c.cidade) return "";
  if (c.vagas === null || c.vagas === undefined) return "";
  if (c.vagas > 0) {
    const dados = c.populacao && c.empresas ? ` (${mil(c.populacao)} habitantes e ${mil(c.empresas)} empresas, segundo o IBGE)` : "";
    return `Em ${c.cidade}${dados} ainda há ${c.vagas} vaga${c.vagas > 1 ? "s" : ""} de unidade na rede.`;
  }
  return `Em ${c.cidade} o limite de unidades da rede já foi atingido, mas posso olhar regiões vizinhas com você.`;
}

const COF = "Antes de qualquer decisão você recebe a COF, o documento oficial com todas as condições da franquia.";

export function mensagemWhatsApp(chave: string, c: ContextoMensagem): string {
  const nome = nomeParaSaudacao(c.nome);
  const oi = nome ? `Olá, ${nome}!` : "Olá!";
  const regiao = fraseRegiao(c);
  const linhaRegiao = regiao ? `\n\n${regiao}` : "";
  switch (chave) {
    case "abertura":
      return `${oi} Aqui é da Smarter Estágios. Vi que você pediu informações sobre a franquia${c.cidade ? ` em ${c.cidade}` : ""}.${linhaRegiao}\n\nPosso te explicar como funciona em uma conversa rápida? Qual o melhor horário para você?`;
    case "mercado_regiao":
      return `${oi} Separei os dados da sua região${c.cidade ? ` (${c.cidade})` : ""} para a nossa conversa.${linhaRegiao}\n\n${COF}\n\nPosso te ligar hoje ou amanhã?`;
    case "convite_reuniao":
      return `${oi} Que tal marcarmos uma reunião de 30 minutos para eu apresentar o modelo, tirar suas dúvidas e ver se faz sentido para o seu momento?${linhaRegiao}\n\nMe diga dois horários que funcionam para você.`;
    case "encerramento":
      return `${oi} Tentei falar com você algumas vezes sobre a franquia Smarter e não quero ser inconveniente. Se ainda tiver interesse, é só me responder aqui que retomamos. Se não for o momento, sem problema, vou deixar seu contato em espera.`;
    case "resgate_abertura":
      return `${oi} Aqui é da Smarter Estágios. Há um tempo você pediu informações sobre a franquia e eu não consegui retornar. Peço desculpas pela demora.${linhaRegiao}\n\nVocê ainda tem interesse em empreender com a gente? Se sim, me diga o melhor horário para conversarmos.`;
    case "resgate_regiao":
      return `${oi} Atualizei os dados da sua região${c.cidade ? ` (${c.cidade})` : ""}.${linhaRegiao}\n\n${COF}\n\nVale uma conversa de 15 minutos?`;
    default:
      return "";
  }
}

/** Roteiro curto para a ligação de qualificação. */
export function roteiroLigacao(c: ContextoMensagem): string {
  const regiao = fraseRegiao(c);
  return [
    `Ligar para ${primeiro(c.nome) || "o lead"}${c.cidade ? ` (${c.cidade})` : ""}.`,
    "1. Confirmar o interesse e o que o motivou a pedir informações.",
    "2. Perguntar o capital disponível: o modelo Home Office pede de R$ 27,3 mil a R$ 42,5 mil no total, o Escritório de R$ 60 mil a R$ 93 mil (COF).",
    "3. Perguntar em quanto tempo quer começar e se terá dedicação integral.",
    regiao ? `4. Informar a região: ${regiao}` : "4. Confirmar a cidade onde quer atuar.",
    "5. Se fizer sentido, propor a reunião de apresentação e registrar a qualificação no sistema.",
    "Não prometa retorno, prazo de retorno ou faturamento.",
  ].join("\n");
}

/** Trecho de região para os e-mails (vazio quando não se sabe). */
export function trechoRegiaoEmail(c: ContextoMensagem): string {
  return fraseRegiao(c);
}
