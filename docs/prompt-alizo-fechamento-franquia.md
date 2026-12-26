Precisamos finalizar a integração do Victor (agente Sales) com o fechamento de franquia da Smarter Matriz. O Victor conduz a negociação; a Lia, no sistema Smarter, confere e executa as etapas contratuais.

SITUAÇÃO ATUAL: as rotas abaixo estão PUBLICADAS, mas o envio automático de contrato está DESLIGADO: a rota 2 responde automacao_desligada até a Smarter ligar. Desenvolva e teste do seu lado com respostas simuladas. Só use a credencial em produção quando a Smarter entregar o token e indicar um lead fictício.

BASE: https://sistema.smarterestagios.com.br

AUTENTICAÇÃO
- Header: Authorization: Bearer <token>
- Token exclusivo de fechamento, apenas da Matriz. Não é o mesmo do mapa, do CRM nem dos estados.
- A Smarter entregará o token por canal seguro. Guarde somente no cofre de segredos; nunca em prompt, chat ou log.
- Crie o campo de configuração "Token de fechamento de franquia (Matriz)".

Respostas de sucesso: { "success": true, "data": {...} }
Erros: 400 PARTNER_INVALID_PARAM, 401 PARTNER_UNAUTHORIZED, 404 PARTNER_NOT_FOUND, 409 (ver abaixo), 429 PARTNER_RATE_LIMITED (aguarde e tente de novo).
404 significa que o lead da Alizo não está vinculado a um lead da Smarter: passe para uma pessoa e não crie cadastro pelo formulário genérico.

ROTA 1 - LINK PESSOAL DO CANDIDATO (30 por minuto)
POST /api/partners/franquia/link-cadastro
Corpo: { "alizoLeadId": "<id do lead na Alizo>" }
Retorno: leadId, alizoLeadId, materialUrl (apresentação e COF), cadastroUrl, expiresAt
409 CONTRATO_JA_ENVIADO ou LEAD_PERDIDO.

Regras:
- Envie os links somente ao próprio candidato.
- NÃO abra, não baixe e não gere prévia desses links pelo servidor. O download da COF é o registro legal da entrega.
- Não grave as URLs em log.
- O candidato precisa baixar a COF pelo materialUrl e preencher o cadastro pelo cadastroUrl.

ROTA 2 - PEDIDO DE FECHAMENTO (20 por minuto)
POST /api/partners/franquia/fechamento
Corpo:
{
  "alizoLeadId": "...",
  "requestId": "<id do seu pedido, opcional>",
  "condicao": { "projeto": "PROJETO_EXPANSAO", "codigo": "<código>", "valor": <número> },
  "territorio": { "codigoIbge": "<7 dígitos>", "bairro": "<nome>" }
}

- "codigo" e "valor" são os da condição cadastrada na Smarter. A Matriz vai informá-los; não invente, não negocie outro valor e não envie o pedido enquanto não os tiver.
- "codigoIbge" e o nome do bairro vêm da API do mapa de regiões que você já usa (?uf=, ?busca=, ?codigo=).
- "bairro" é obrigatório quando a cidade tem mais de uma vaga.
- Só envie o pedido quando o candidato tiver confirmado que aceita a condição e a região.
- Repetir o pedido é seguro: não gera segundo contrato nem segundo envio.

ROTA 3 - SITUAÇÃO (60 por minuto)
GET /api/partners/franquia/fechamento?alizoLeadId=<id>

Campos das rotas 2 e 3: status, reviewReasons, contractId, contractSentAt, signatureValidatedAt, unitActivatedAt, pixReconciledAt. A rota 2 pode trazer availableAt.

COMO AGIR EM CADA STATUS
- aguardando_cadastro: peça que o candidato preencha o cadastro pelo link pessoal.
- pronto_para_pedido: cadastro recebido; faça o pedido quando a condição e a região estiverem aceitas.
- aguardando_prazo_cof: a lei exige 10 dias após a entrega da COF. Informe a data de availableAt, agende um novo POST para essa data (a Smarter não reenvia sozinha) e não prometa o contrato antes.
- automacao_desligada: nada foi feito. Passe para uma pessoa.
- enviando: nada confirmado. Consulte de novo em alguns minutos.
- aguardando_assinatura: informe que o contrato foi enviado ao e-mail do cadastro.
- unidade_ativada: confirme a ativação. Se reviewReasons tiver email_de_acesso_nao_confirmado, não afirme que o e-mail de acesso chegou.
- revisao_humana: diga que a equipe vai conferir, sem prometer prazo e sem expor os motivos técnicos. Avise o responsável da Matriz. Não repita o pedido sem que a pendência seja resolvida.

Se reviewReasons tiver cof_sem_registro ou cof_versao_divergente, peça ao candidato que abra novamente a COF pelo link pessoal.

REGRAS GERAIS
- Nunca diga que algo foi feito sem o campo correspondente preenchido: contractSentAt (contrato enviado), signatureValidatedAt (assinatura validada), unitActivatedAt (unidade ativada), pixReconciledAt (pagamento conciliado).
- A venda só é "ganha" com assinatura validada E pagamento conciliado. Continue usando a API de estados (closingAllowed) com a credencial própria dela.
- Não gere cobrança, Pix ou contrato por conta própria.
- Não envie mensagens a clientes durante os testes e não use lead real.

ENTREGUE DE VOLTA
1. Onde o token de fechamento será configurado.
2. Como o Victor dispara as rotas 1 e 2 e como agenda o novo pedido em availableAt.
3. Resultado dos testes simulados: sem vínculo (404), pedido repetido, aguardando_prazo_cof, revisao_humana, aguardando_assinatura e unidade_ativada.
4. Confirmação de que nenhum link ou token aparece em log.
Não inclua segredos na resposta.
