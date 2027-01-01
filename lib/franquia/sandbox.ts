/** Entrada e persistência da simulação: só a tabela automacao_envios, em linhas do tipo FRANQUIA_SANDBOX. */
import { prisma } from "@/lib/prisma";
import { apiErr, apiOk } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";
import { authenticatePartnerNetworkToken } from "@/lib/partner-auth";
import { estadoInicial, PREFIXO, type EstadoSandbox } from "./sandbox-regras";

const TIPO = "FRANQUIA_SANDBOX";

export async function entrar(req: Request) {
  const auth = await authenticatePartnerNetworkToken(req, "franquia_sandbox");
  if (!auth) return { erro: apiErr("Não autorizado.", 401, "PARTNER_UNAUTHORIZED") };
  if (!checkRateLimit(auth.tokenId, "partner_franquia_sandbox", 60, 60_000)) return { erro: apiErr("Muitas requisições. Tente novamente em instantes.", 429, "PARTNER_RATE_LIMITED") };
  const corpo = req.method === "POST" ? await req.json().catch(() => null) : null;
  const alizoLeadId = String((corpo ? corpo.alizoLeadId : new URL(req.url).searchParams.get("alizoLeadId")) ?? "").trim();
  if (!new RegExp(`^${PREFIXO}[a-zA-Z0-9-]{1,40}$`).test(alizoLeadId)) return { erro: apiErr(`Use um alizoLeadId fictício começando com "${PREFIXO}".`, 400, "PARTNER_INVALID_PARAM") };
  return { corpo, alizoLeadId };
}

const chave = (alizoLeadId: string) => `frq_sbx_${alizoLeadId}`;

export async function ler(alizoLeadId: string): Promise<EstadoSandbox> {
  const r = await prisma.automacaoEnvio.findUnique({ where: { id: chave(alizoLeadId) } });
  return r?.detalhe ? JSON.parse(r.detalhe) : estadoInicial();
}

/** Aplica a mudança só se ninguém gravou no meio; senão relê e tenta de novo. */
export async function mudar<T extends { estado: EstadoSandbox }>(alizoLeadId: string, fn: (e: EstadoSandbox) => T): Promise<T> {
  const id = chave(alizoLeadId);
  for (let i = 0; i < 10; i++) {
    const r = await prisma.automacaoEnvio.findUnique({ where: { id } });
    const novo = fn(r?.detalhe ? JSON.parse(r.detalhe) : estadoInicial());
    const detalhe = JSON.stringify(novo.estado);
    if (!r) {
      try { await prisma.automacaoEnvio.create({ data: { id, tipo: TIPO, refId: alizoLeadId, destinatario: "sandbox", canal: "interno", detalhe } }); return novo; }
      catch (e: any) { if (e?.code !== "P2002") throw e; continue; }
    }
    if (r.detalhe === detalhe) return novo;
    if ((await prisma.automacaoEnvio.updateMany({ where: { id, detalhe: r.detalhe }, data: { detalhe } })).count) return novo;
  }
  throw new Error("Simulação ocupada.");
}

export const responder = (data: unknown) => { const res = apiOk(data); res.headers.set("Cache-Control", "no-store"); return res; };
