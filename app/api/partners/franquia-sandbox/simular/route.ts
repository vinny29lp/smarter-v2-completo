/** POST { alizoLeadId, acao } — faz na simulação o que o candidato, o Autentique ou a Matriz fariam. */
import { apiErr } from "@/lib/api-response";
import { entrar, mudar, responder } from "@/lib/franquia/sandbox";
import { ACOES, simular, situacao, type Acao } from "@/lib/franquia/sandbox-regras";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const e = await entrar(req);
  if (e.erro) return e.erro;
  const acao = e.corpo?.acao as Acao;
  if (!ACOES.includes(acao)) return apiErr(`acao deve ser: ${ACOES.join(", ")}.`, 400, "PARTNER_INVALID_PARAM");
  const r = await mudar(e.alizoLeadId!, (s) => { const n = simular(s, acao, new Date()); return { estado: n ?? s, foraDeOrdem: !n }; });
  if (r.foraDeOrdem) return apiErr("Passo fora de ordem para este lead simulado.", 409, "SANDBOX_ORDEM");
  return responder(situacao(e.alizoLeadId!, r.estado));
}
