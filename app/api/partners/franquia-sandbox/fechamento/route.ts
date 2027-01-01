/** GET/POST — mesma forma da rota real de fechamento, sem nenhum efeito fora da simulação. */
import { apiErr } from "@/lib/api-response";
import { entrar, ler, mudar, responder } from "@/lib/franquia/sandbox";
import { pedir, situacao } from "@/lib/franquia/sandbox-regras";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const e = await entrar(req);
  if (e.erro) return e.erro;
  return responder(situacao(e.alizoLeadId!, await ler(e.alizoLeadId!)));
}

export async function POST(req: Request) {
  const e = await entrar(req);
  if (e.erro) return e.erro;
  const b = e.corpo;
  const codigoIbge = String(b?.territorio?.codigoIbge ?? "");
  const codigo = String(b?.condicao?.codigo ?? "");
  const valor = Number(b?.condicao?.valor);
  if (!codigo || !(valor > 0) || !/^\d{7}$/.test(codigoIbge)) return apiErr("Informe alizoLeadId, condicao {projeto, codigo, valor} e territorio {codigoIbge, bairro?}.", 400, "PARTNER_INVALID_PARAM");
  const pedido = { condicao: { projeto: String(b.condicao.projeto ?? ""), codigo, valor }, territorio: { codigoIbge, bairro: String(b.territorio.bairro ?? "").slice(0, 80) || undefined } };
  const { resposta } = await mudar(e.alizoLeadId!, (s) => pedir(e.alizoLeadId!, s, pedido, new Date()));
  return responder(resposta);
}
