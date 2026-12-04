/** Conteúdo do kit de prospecção de empresas (scripts de visita/ligação e objeções). Sem promessa de número ou economia. */

export interface Passo { titulo: string; texto: string }
export interface Objecao { objecao: string; resposta: string }

export const SCRIPT_VISITA: Passo[] = [
  { titulo: "1. Abertura (15 segundos)", texto: "Bom dia! Sou {nome}, da Smarter Estágios, aqui da região. Posso falar 2 minutos com quem cuida de contratação ou do administrativo?" },
  { titulo: "2. Gancho", texto: "Ajudamos empresas daqui a contar com estagiários sem burocracia: a gente seleciona os candidatos e cuida do contrato, do seguro e do acompanhamento. A empresa só escolhe quem quer entrevistar." },
  { titulo: "3. Pergunta de descoberta", texto: "Hoje a empresa tem estagiários ou já pensou em ter? Em qual área faria mais diferença: administrativo, atendimento, vendas, TI?" },
  { titulo: "4. Fechamento da visita", texto: "Deixo com você o cartão com o QR code: em 2 minutos a empresa se cadastra e eu volto com os perfis. Posso te chamar no WhatsApp amanhã para confirmar?" },
  { titulo: "5. Depois da visita", texto: "Registre a visita na Trilha, mande no mesmo dia o link /cadastro/empresa pelo WhatsApp e agende o retorno em 3 dias." },
];

export const SCRIPT_LIGACAO: Passo[] = [
  { titulo: "1. Abertura", texto: "Olá, {contato}? Aqui é {nome}, da Smarter Estágios de {cidade}. Tem 1 minuto? Prometo ser objetivo." },
  { titulo: "2. Motivo da ligação", texto: "Ajudamos empresas da região a contratar estagiários sem burocracia. Seleciono candidatos já triados e cuidamos do contrato, seguro e acompanhamento. Queria entender se faz sentido para a {empresa}." },
  { titulo: "3. Perguntas", texto: "Vocês já trabalham com estagiários hoje? Existe alguma vaga ou área que está sobrecarregada? Quem decide essa contratação?" },
  { titulo: "4. Próximo passo", texto: "Posso te mandar no WhatsApp uma apresentação curta e o link de cadastro? Quando eu te chamo de novo para tirar dúvidas?" },
  { titulo: "5. Se cair na caixa postal ou na recepção", texto: "Deixe recado curto: nome, Smarter Estágios, e que vai mandar uma mensagem por WhatsApp. Não explique o serviço no recado." },
];

export const OBJECOES: Objecao[] = [
  { objecao: "Já temos estagiários / já usamos outro agente de integração.", resposta: "Ótimo, então vocês conhecem o valor. Não precisa trocar nada agora: posso ser uma segunda opção para as próximas vagas e vocês comparam o atendimento." },
  { objecao: "Não tenho vaga no momento.", resposta: "Sem problema. Posso deixar o cadastro feito para que, quando surgir a necessidade, a vaga abra em minutos. O cadastro não tem custo e não obriga a nada." },
  { objecao: "Estagiário dá muito trabalho / é burocrático.", resposta: "A burocracia é justamente o que a gente assume: contrato, seguro, documentos e acompanhamento ficam com a Smarter. Para a empresa fica a escolha de quem entrevistar." },
  { objecao: "Quanto custa?", resposta: "Depende do porte e da quantidade de estagiários. Prefiro te mostrar na apresentação e fazer uma proposta para a sua realidade, sem compromisso." },
  { objecao: "Preciso falar com o sócio / outra pessoa.", resposta: "Claro. Posso te mandar um resumo curto para você encaminhar? Se preferir, marco uma conversa de 10 minutos com os dois." },
  { objecao: "Já tive experiência ruim com estagiário.", resposta: "Faz sentido. Por isso a triagem e o acompanhamento: o candidato passa por avaliação antes e a Smarter acompanha durante o estágio. Conta o que aconteceu que eu mostro como a gente trata isso." },
  { objecao: "Me manda por e-mail / WhatsApp que eu vejo depois.", resposta: "Mando agora. Para eu não te incomodar à toa, posso te chamar na quinta para saber o que achou?" },
];

export const MENSAGENS_PRONTAS: Passo[] = [
  { titulo: "WhatsApp após visita", texto: "Olá, {contato}! Foi um prazer conversar hoje. Sou {nome}, da Smarter Estágios. Segue o link para a {empresa} se cadastrar em 2 minutos: {linkCadastro}. Qualquer dúvida, é só chamar por aqui." },
  { titulo: "WhatsApp primeiro contato", texto: "Olá! Sou {nome}, da Smarter Estágios, unidade {cidade}. Ajudamos empresas da região a contar com estagiários sem burocracia. Preparamos uma apresentação rápida: {linkParceria}. Posso te explicar como funciona?" },
  { titulo: "Retorno em 3 dias", texto: "Olá, {contato}! Passando para saber se conseguiu ver o material da Smarter Estágios. Se fizer sentido, fazemos o cadastro juntos em poucos minutos." },
];

/** Troca {chaves} pelos dados disponíveis; chaves sem valor ficam visíveis para a pessoa completar. */
export function preencher(texto: string, dados: Record<string, string | undefined>): string {
  return texto.replace(/\{(\w+)\}/g, (m, k) => dados[k] || m);
}
