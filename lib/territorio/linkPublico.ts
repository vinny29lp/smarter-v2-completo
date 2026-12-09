/**
 * Link público (somente leitura) das regiões, para o agente de vendas externo.
 * Reaproveita partner_api_tokens (escopo "franquia_regioes"), sem migration.
 * O token do link é derivado do id da linha (HMAC com NEXTAUTH_SECRET): a Matriz consegue COPIAR o mesmo
 * link quantas vezes precisar, e revogar/regenerar invalida o anterior na hora.
 */
import { createHmac, randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { hashPartnerToken } from "@/lib/partner-auth";

export const ESCOPO_REGIOES = "franquia_regioes";
const DESCRICAO = "Regiões disponíveis — link público do agente de vendas (Alizo)";

const segredo = () => process.env.NEXTAUTH_SECRET || "";
export const tokenDoId = (id: string) => createHmac("sha256", segredo()).update(`franquia_regioes:${id}`).digest("base64url").slice(0, 40);

/** Linha ativa do link, se o token derivado ainda confere com o hash gravado (segredo não mudou). */
export async function linkAtivo(): Promise<{ id: string; token: string } | null> {
  if (!segredo()) return null;
  const rows = await prisma.partnerApiToken.findMany({ where: { franchiseId: null, ativo: true, scopes: { has: ESCOPO_REGIOES } }, orderBy: { createdAt: "desc" } });
  for (const r of rows) {
    const token = tokenDoId(r.id);
    if (hashPartnerToken(token) === r.tokenHash) return { id: r.id, token };
  }
  return null;
}

/** Revoga o(s) link(s) atual(is) e cria um novo. */
export async function gerarLink(): Promise<{ id: string; token: string }> {
  if (!segredo()) throw new Error("NEXTAUTH_SECRET ausente");
  await prisma.partnerApiToken.updateMany({ where: { franchiseId: null, scopes: { has: ESCOPO_REGIOES } }, data: { ativo: false } });
  const id = randomUUID();
  const token = tokenDoId(id);
  await prisma.partnerApiToken.create({ data: { id, tokenHash: hashPartnerToken(token), franchiseId: null, descricao: DESCRICAO, ativo: true, scopes: [ESCOPO_REGIOES] } });
  return { id, token };
}

export async function revogarLink(): Promise<number> {
  const r = await prisma.partnerApiToken.updateMany({ where: { franchiseId: null, ativo: true, scopes: { has: ESCOPO_REGIOES } }, data: { ativo: false } });
  return r.count;
}

/** Valida o token da URL. Atualiza "último acesso" sem bloquear a resposta. */
export async function tokenRegioesValido(token: string): Promise<boolean> {
  if (!token || token.length < 20 || token.length > 80) return false;
  const rec = await prisma.partnerApiToken.findUnique({ where: { tokenHash: hashPartnerToken(token) } });
  if (!rec || !rec.ativo || !rec.scopes.includes(ESCOPO_REGIOES)) return false;
  prisma.partnerApiToken.update({ where: { id: rec.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return true;
}
