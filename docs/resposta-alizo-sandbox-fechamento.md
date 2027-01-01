# Resposta da Smarter: validação do Victor com lead fictício

**Situação:** não façam POST nas rotas reais (`/api/partners/franquia/...`). A produção não tem modo de teste. Criamos uma simulação separada (`/api/partners/franquia-sandbox/...`), **publicada** e testada na Smarter. Usem somente ela, com a credencial de simulação.

## 1. Código e valor

- `valor` é em **reais**: R$ 6.000 = `6000`. Enviar `600000` vira revisão (`valor_diferente_da_condicao`).
- Na simulação: `codigo` = `SANDBOX-EXPANSAO`, `valor` = `6000`, `projeto` = `PROJETO_EXPANSAO`.
- O código da condição **real ainda não foi definido** pela Matriz. Não usem o de teste em produção.

## 2. Lead e território fictícios

`alizoLeadId`: qualquer um começando com `sbx-` (sugestão: `sbx-victor-001`). Começa sem link e sem cadastro. Nenhum vínculo precisa ser criado.

| codigoIbge (fictício) | bairro | Resultado |
|---|---|---|
| `9999999` | não exige | livre |
| `9999998` | `Jardim` | livre |
| `9999998` | `Centro` | `territorio_bairro_ocupado` |
| `9999998` | sem bairro | `bairro_obrigatorio` |
| `9999997` | não exige | `territorio_sem_vaga` |

## 3. Proteções no servidor

Credencial própria (escopo `franquia_sandbox`), que não vale nas rotas reais, e a credencial real não vale na simulação. Só aceita ids `sbx-`. O código grava apenas o estado da simulação: não acessa leads, território ou unidades, não chama o Autentique e não envia e-mail, mensagem ou cobrança. Os links devolvidos são `https://sandbox.invalid/...` e não abrem.

Header: `Authorization: Bearer <token do cofre>`. Limite: 60 por minuto.

## 4. Sequência

Base: `https://sistema.smarterestagios.com.br/api/partners/franquia-sandbox`

| # | Chamada | Corpo | Resultado |
|---|---|---|---|
| 0 | `POST /simular` | `{"alizoLeadId":"sbx-victor-001","acao":"reiniciar"}` | estado zerado |
| 1 | `POST /link-cadastro` | `{"alizoLeadId":"sbx-victor-001"}` | `materialUrl`, `cadastroUrl`, `expiresAt` |
| 2 | `POST /simular` | `acao: "cadastro"` | `pronto_para_pedido` |
| 3 | `POST /simular` | `acao: "entregar_cof"` | registra a entrega |
| 4 | `POST /fechamento` | pedido abaixo | `aguardando_prazo_cof` e `availableAt` |
| 5 | `POST /simular` | `acao: "avancar_prazo"` | prazo cumprido |
| 6 | `POST /fechamento` | mesmo pedido | `aguardando_assinatura`, `sandbox.envios: 1` |
| 7 | `POST /fechamento` | mesmo `requestId` | mesmo `contractId` e `contractSentAt`, `envios: 1` |
| 8 | `POST /simular` | `acao: "assinar"` | `revisao_humana` (`ativacao_da_unidade_nao_confirmada`) até ativar |
| 9 | `POST /simular` | `acao: "ativar"` | `unidade_ativada`, `closingAllowed: false` |
| 10 | `POST /simular` | `acao: "conciliar_pix"` | `pixReconciledAt`, mesmo `contractId`, `closingAllowed: true` |
| 11 | `GET /fechamento?alizoLeadId=sbx-victor-001` | | confere o estado |

```json
{
  "alizoLeadId": "sbx-victor-001",
  "requestId": "teste-001",
  "condicao": { "projeto": "PROJETO_EXPANSAO", "codigo": "SANDBOX-EXPANSAO", "valor": 6000 },
  "territorio": { "codigoIbge": "9999999" }
}
```

Resposta redigida do passo 10:

```json
{ "success": true, "data": {
  "alizoLeadId": "sbx-victor-001", "leadId": "lead_sbx-victor-001",
  "status": "unidade_ativada", "reviewReasons": [],
  "contractId": "fct_sandbox_sbx-victor-001",
  "contractSentAt": "<data>", "signatureValidatedAt": "<data>",
  "unitActivatedAt": "<data>", "pixReconciledAt": "<data>",
  "closingAllowed": true, "sandbox": { "envios": 1 }
} }
```

Falha de envio: reiniciar, repetir 1, 2, 3 e 5, chamar `acao: "falhar_proximo_envio"` e então o pedido. Resultado: `falha_no_envio`; repetir não reenvia. Passo fora de ordem: `409 SANDBOX_ORDEM`.

### Diferenças para a produção

- `closingAllowed` e `sandbox` aparecem juntos na rota de fechamento só na simulação. Em produção, `closingAllowed` vem da API de estados.
- A proteção contra duplicidade é **por lead**, não por `requestId`: um `requestId` novo para o mesmo lead também não gera segundo contrato.
- Na produção, assinatura e ativação acontecem juntas, e o Autentique é consultado a cada 30 minutos.

## 5. Credencial

A Matriz gera o token em Integrações → "Fechamento de franquia (simulação)" e o cola direto no cofre de segredos da Alizo. Nunca em chat. O token real de fechamento **não** será entregue nesta etapa.
