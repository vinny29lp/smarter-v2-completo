# Integração Alizo (Victor) → Lia: fechamento de franquia da Matriz

**Situação em 25/12/2026: publicado (commit ed5f1bb), com o envio automático desligado.**

Base: `https://sistema.smarterestagios.com.br`

## Autenticação

`Authorization: Bearer <token>` — escopo exclusivo `franquia_fechamento`, token de rede da Matriz, gerado em Integrações → "Fechamento de franquia (ações)". Guardar só no cofre de segredos. Os tokens de mapa, CRM e estados não servem aqui.

Respostas: `{ "success": true, "data": {...} }`. Erros: `401 PARTNER_UNAUTHORIZED`, `400 PARTNER_INVALID_PARAM`, `404 PARTNER_NOT_FOUND`, `429 PARTNER_RATE_LIMITED`.

O lead precisa estar vinculado ao `alizoLeadId` (conversa do WhatsApp da Matriz no Sales). Sem vínculo: 404.

## 1. Link pessoal — `POST /api/partners/franquia/link-cadastro` (30/min)

```json
{ "alizoLeadId": "..." }
```

Devolve `leadId`, `alizoLeadId`, `materialUrl` (apresentação e COF), `cadastroUrl` e `expiresAt`. Repetir devolve o mesmo link enquanto válido. `409 CONTRATO_JA_ENVIADO` ou `409 LEAD_PERDIDO`.

Regras para o Victor:
- Enviar os dois links ao candidato, e só a ele. Não usar o formulário genérico.
- **Não abrir nem baixar os links pelo servidor.** O download da COF é o registro legal da entrega; um acesso automático registraria uma entrega que não ocorreu.
- Não gravar as URLs em log.

## 2. Pedido de fechamento — `POST /api/partners/franquia/fechamento` (20/min)

```json
{
  "alizoLeadId": "...",
  "requestId": "identificador do pedido (opcional)",
  "condicao": { "projeto": "PROJETO_EXPANSAO", "codigo": "<código cadastrado na Smarter>", "valor": 0 },
  "territorio": { "codigoIbge": "0000000", "bairro": "obrigatório se a cidade tiver mais de uma vaga" }
}
```

A forma de pagamento não vem no pedido: é a da condição cadastrada na Smarter. Valor diferente do cadastrado não é aceito.

Conferências antes do envio: condição aprovada e dentro da validade; valor igual ao do CRM, se já preenchido; cadastro completo (CPF válido); cidade do cadastro igual à do território; e-mail e CNPJ sem uso no sistema; lead não perdido; COF registrada pelo sistema, na versão vigente, há 10 dias ou mais; vaga no território.

Repetir o pedido é seguro: nunca há segundo contrato nem segundo envio.

## 3. Situação — `GET /api/partners/franquia/fechamento?alizoLeadId=...` (60/min)

Mesmo formato da resposta do POST:

| Campo | Conteúdo |
|---|---|
| `status` | ver abaixo |
| `reviewReasons` | motivos, quando em revisão |
| `availableAt` | só em `aguardando_prazo_cof` (só no POST) |
| `contractId` | identificador opaco |
| `contractSentAt` | contrato enviado (confirmado pelo Autentique) |
| `signatureValidatedAt` | assinatura confirmada pelo Autentique |
| `unitActivatedAt` | unidade criada |
| `pixReconciledAt` | pagamento conciliado pela Matriz |

| `status` | O que o Victor pode dizer |
|---|---|
| `aguardando_cadastro` | Falta preencher o cadastro |
| `pronto_para_pedido` | Cadastro recebido (só no GET) |
| `aguardando_prazo_cof` | Contrato sai a partir de `availableAt`; repetir o pedido nessa data |
| `automacao_desligada` | Nada foi feito |
| `enviando` | Nada confirmado; consultar de novo |
| `aguardando_assinatura` | Contrato enviado para o e-mail do cadastro |
| `aguardando_liberacao` | Assinatura validada. Acesso ao sistema e ao treinamento a partir de `availableAt` (24h) |
| `unidade_ativada` | Unidade criada. Com `email_de_acesso_nao_confirmado`, não afirmar que o e-mail chegou |
| `revisao_humana` | A equipe vai conferir; não prometer prazo |

`availableAt` não é reenviado automaticamente: a Alizo precisa repetir o POST.

O `closingAllowed` da API de estados continua exigindo assinatura **e** Pix conciliado.

## Motivos de revisão

`condicao_nao_aprovada`, `condicao_vencida`, `valor_diferente_da_condicao`, `valor_diferente_do_crm`, `pagamento_diferente_do_crm`, `projeto_nao_reconhecido`, `cadastro_incompleto`, `cidade_diferente_do_cadastro`, `email_ja_usado_no_sistema`, `cnpj_ja_usado_no_sistema`, `lead_marcado_como_perdido`, `cof_sem_registro`, `cof_versao_divergente`, `municipio_inexistente`, `territorio_sem_vaga`, `territorio_bairro_ocupado`, `territorio_demarcacao_indefinida`, `bairro_obrigatorio`, `bairro_desconhecido`, `reserva_em_outra_regiao`, `falha_no_envio`, `envio_sem_confirmacao`, `ativacao_da_unidade_nao_confirmada`.

A Matriz recebe aviso no sistema e por e-mail quando um pedido para. Depois de corrigir, a Alizo repete o POST. Nos casos `falha_no_envio` e `envio_sem_confirmacao`, o pedido da Alizo não reenvia: a Matriz confere no painel do Autentique e usa o botão "Enviar contrato". Se o documento existir lá apesar da falha, não reenviar e tratar manualmente.

A região é reservada no envio e continua reservada se o envio falhar; liberar no mapa se o negócio não seguir.

## Para ligar o envio automático (configuração na Vercel)

| Variável | Valor |
|---|---|
| `FRANQUIA_FECHAMENTO_AUTO_ATIVO` | `true` para ligar o envio automático |
| `FRANQUIA_CONDICOES_APROVADAS` | `[{"codigo":"...","valor":0,"formaPagamento":"...","validaAte":"AAAA-MM-DD","isencaoPrimeiroMesSistema":false}]` |
| `FRANQUIA_COF_VERSAO` | versão da COF publicada (padrão `07/2026`) |
| `FRANQUIA_CONTRATO_VERSAO_APROVADA` | `2027-01-r1`, só depois da aprovação jurídica da minuta |
| `FRANQUIA_FECHAMENTO_LEADS` | ids dos leads liberados para envio automático; vazio = nenhum, `*` = todos |

Sem as duas primeiras, nenhum contrato sai sozinho. Ao trocar o PDF da COF, atualizar a versão. Downloads anteriores à publicação não têm versão registrada: esses leads precisam abrir a COF de novo.

Sem migração de banco.
