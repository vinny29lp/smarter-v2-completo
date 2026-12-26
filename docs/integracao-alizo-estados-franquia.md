# Contrato de integração: estados de fechamento de franquia (Smarter → Alizo)

Situação em 23/12/2026: publicado em produção (commit 0a477c0).

## Endpoint

`GET https://sistema.smarterestagios.com.br/api/partners/franquia-estados`

Somente leitura. A Alizo consulta quando precisar (não há webhook).

| Parâmetro | Uso |
|---|---|
| `alizoLeadId` | busca pela referência do lead na Alizo |
| `leadId` | busca pelo identificador da Smarter |
| `limit` (1–200, padrão 50) e `cursor` | sem filtro, lista leads com cadastro ou contrato |

## Autenticação

`Authorization: Bearer <credencial>`

- Credencial exclusiva, gerada pela Franqueadora em **Integrações → Estados de fechamento de franquia**.
- Fica só no servidor da Alizo. É mostrada uma única vez; gerar de novo invalida a anterior.
- Não serve para o CRM de Franquias, e a credencial do CRM não serve aqui. Token de unidade é recusado.
- Limite: 60 consultas por minuto.

## Resposta

```json
{
  "success": true,
  "data": {
    "asOf": "2027-01-10T15:00:00.000Z",
    "items": [
      {
        "leadId": "V1StGXR8_Z5jdHi6B-myT",
        "contractId": "fct_57fe9041d6ca809efa5a3f09",
        "alizoLeadId": "alz-exemplo-1",
        "alizoLeadIds": ["alz-exemplo-1"],
        "cadastroReceivedAt": "2027-01-05T13:00:00.000Z",
        "contractSentAt": "2027-01-06T13:00:00.000Z",
        "signatureValidatedAt": "2027-01-08T13:30:00.000Z",
        "unitActivatedAt": "2027-01-08T13:30:01.000Z",
        "pixReconciledAt": "2027-01-09T14:00:00.000Z",
        "closingAllowed": true
      }
    ],
    "pagination": { "hasMore": false, "nextCursor": null }
  }
}
```

Cadastro recebido, contrato ainda não enviado:

```json
{
  "leadId": "V1StGXR8_Z5jdHi6B-myT",
  "contractId": null,
  "alizoLeadId": null,
  "alizoLeadIds": [],
  "cadastroReceivedAt": "2027-01-05T13:00:00.000Z",
  "contractSentAt": null,
  "signatureValidatedAt": null,
  "unitActivatedAt": null,
  "pixReconciledAt": null,
  "closingAllowed": false
}
```

Erros: `401` sem credencial válida, `404` lead ou referência desconhecidos, `429` limite excedido.

## Significado dos campos

| Campo | Quando é preenchido |
|---|---|
| `contractId` | existe contrato aceito pelo provedor de assinatura; muda se o documento mudar |
| `contractSentAt` | o Autentique aceitou o documento. Não confirma entrega na caixa de entrada |
| `signatureValidatedAt` | o sistema consultou o Autentique e confirmou a assinatura do candidato (consulta a cada 30 min) |
| `unitActivatedAt` | a unidade do candidato foi criada no sistema (não significa pagamento) |
| `pixReconciledAt` | a Franqueadora registrou o Pix deste contrato depois de conferir o extrato |
| `closingAllowed` | os três acima preenchidos para o mesmo contrato |

## Regras para a Alizo

1. Só marcar a venda como fechada com `closingAllowed: true`, respeitadas as demais etapas (incluindo o prazo da COF).
2. Cada resposta é o retrato atual e substitui o anterior. Um campo pode voltar a `null` (conciliação desfeita).
3. `alizoLeadId` pode ser `null` enquanto a conversa não estiver vinculada no CRM.
4. Nunca ligar contrato e pagamento por nome, telefone ou e-mail: usar `leadId` + `contractId`.
