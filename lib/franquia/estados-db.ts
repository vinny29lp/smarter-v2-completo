/** Leitura dos estados e registro da conciliação do Pix (tabela de envios, sem migration). */
import { prisma } from "@/lib/prisma";
import { contractIdDe, idPixValido, montarEstado, normalizarIdPix, TIPO_PIX, type EstadoNegociacao, type LeadEstado } from "./estados";

const VINCULOS_ALIZO = ["FRANQUIA_SALES", "FRANQUIA_WHATSAPP"];
const PREFIXO = "alizo:";
export const SELECT_ESTADO = { id: true, cadastroEm: true, contratoDocId: true, contratoEnviadoEm: true, contratoAssinadoEm: true, franchiseId: true } as const;

export async function estadosDe(leads: (LeadEstado & { franchiseId?: string | null })[]): Promise<EstadoNegociacao[]> {
  const contratos = leads.flatMap((l) => (l.contratoDocId ? [contractIdDe(l.id, l.contratoDocId)] : []));
  const unidades = new Map((await prisma.franchise.findMany({ where: { id: { in: leads.flatMap((l) => (l.franchiseId ? [l.franchiseId] : [])) } }, select: { id: true, createdAt: true } })).map((f) => [f.id, f.createdAt]));
  const [vinculos, pix] = await Promise.all([
    prisma.automacaoEnvio.findMany({
      where: { tipo: { in: VINCULOS_ALIZO }, refId: { in: leads.map((l) => l.id) }, destinatario: { startsWith: PREFIXO } },
      orderBy: { createdAt: "desc" }, select: { refId: true, destinatario: true },
    }),
    prisma.automacaoEnvio.findMany({ where: { tipo: TIPO_PIX, refId: { in: contratos } }, select: { refId: true, createdAt: true } }),
  ]);
  const pagos = pix.map((p) => ({ contractId: p.refId, em: p.createdAt }));
  return leads.map((l) => {
    const ids = [...new Set(vinculos.filter((v) => v.refId === l.id).map((v) => v.destinatario.slice(PREFIXO.length)).filter((i) => i !== "pendente"))];
    return montarEstado({ ...l, unidadeCriadaEm: l.franchiseId ? unidades.get(l.franchiseId) : null }, ids, pagos);
  });
}

/** lead.id cujo vínculo com a Alizo é este. */
export async function leadIdDaAlizo(alizoLeadId: string): Promise<string | null> {
  const v = await prisma.automacaoEnvio.findFirst({ where: { tipo: { in: VINCULOS_ALIZO }, destinatario: `${PREFIXO}${alizoLeadId}` }, select: { refId: true } });
  return v?.refId ?? null;
}

export async function pixDoContrato(leadId: string, contratoDocId: string | null) {
  if (!contratoDocId) return null;
  const r = await prisma.automacaoEnvio.findFirst({ where: { tipo: TIPO_PIX, refId: contractIdDe(leadId, contratoDocId) }, orderBy: { createdAt: "asc" } });
  if (!r) return null;
  let d: any = {};
  try { d = JSON.parse(r.detalhe || "{}"); } catch { /* registro antigo sem JSON */ }
  return { em: r.createdAt, idPix: String(d.idPix || ""), valor: typeof d.valor === "number" ? d.valor : null };
}

type Resultado = { ok: true } | { ok: false; status: number; erro: string };

/** A Matriz confirma que o Pix DESTE contrato está no extrato. Declaração ou comprovante não bastam. */
export async function conciliarPix(leadId: string, userId: string, body: { idPix?: unknown; valor?: unknown; conferiNoExtrato?: unknown }): Promise<Resultado> {
  const lead = await prisma.franquiaLead.findUnique({ where: { id: leadId }, select: SELECT_ESTADO });
  if (!lead) return { ok: false, status: 404, erro: "Lead não encontrado." };
  if (!lead.contratoDocId) return { ok: false, status: 409, erro: "Envie o contrato antes de conciliar o pagamento." };
  if (body.conferiNoExtrato !== true) return { ok: false, status: 400, erro: "Confirme que conferiu o Pix no extrato bancário." };
  const idPix = normalizarIdPix(body.idPix);
  if (!idPixValido(idPix)) return { ok: false, status: 400, erro: "Informe o identificador do Pix que aparece no extrato." };
  const valor = Number(body.valor);
  if (!isFinite(valor) || valor <= 0) return { ok: false, status: 400, erro: "Informe o valor recebido." };

  const contractId = contractIdDe(lead.id, lead.contratoDocId);
  if (await pixDoContrato(lead.id, lead.contratoDocId)) return { ok: false, status: 409, erro: "O Pix deste contrato já foi conciliado." };
  const usado = await prisma.automacaoEnvio.findFirst({ where: { tipo: TIPO_PIX, detalhe: { contains: `"idPix":"${idPix}"` } }, select: { id: true } });
  if (usado) return { ok: false, status: 409, erro: "Este Pix já foi usado em outro contrato." };

  await prisma.automacaoEnvio.create({ data: { tipo: TIPO_PIX, refId: contractId, destinatario: userId, canal: "interno", detalhe: JSON.stringify({ idPix, valor, leadId: lead.id }) } });
  await prisma.franquiaNota.create({ data: { leadId: lead.id, tipo: "etapa", texto: `💰 Pix conciliado no extrato (R$ ${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}).` } }).catch(() => {});
  return { ok: true };
}

export async function desfazerPix(leadId: string): Promise<Resultado> {
  const lead = await prisma.franquiaLead.findUnique({ where: { id: leadId }, select: SELECT_ESTADO });
  if (!lead?.contratoDocId) return { ok: false, status: 404, erro: "Não há conciliação para desfazer." };
  const r = await prisma.automacaoEnvio.deleteMany({ where: { tipo: TIPO_PIX, refId: contractIdDe(lead.id, lead.contratoDocId) } });
  if (!r.count) return { ok: false, status: 404, erro: "Não há conciliação para desfazer." };
  await prisma.franquiaNota.create({ data: { leadId, tipo: "alerta", texto: "↩️ Conciliação do Pix desfeita." } }).catch(() => {});
  return { ok: true };
}
