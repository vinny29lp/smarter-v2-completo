/**
 * POST /api/public/franquia/cadastro — cadastro de fechamento LIVRE (sem token).
 * Para o candidato que decidiu depois da reunião e ainda não está no CRM: ao enviar, o lead é criado já na etapa
 * "cadastro_recebido" e entra no fluxo normal (Matriz ajusta valor/região, envia o contrato, unidade, treinamento).
 * Se já existe lead com o mesmo e-mail ou telefone, o cadastro é vinculado a ele (sem duplicar).
 * Nunca sobrescreve um cadastro já enviado nem um contrato já emitido: nesses casos só avisa a Matriz.
 */
import { NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIpFromRequest } from "@/lib/rate-limit";
import { validarCadastro } from "@/lib/franquia/cadastro";
import { novoPrazo, linkValido } from "@/lib/franquia/link";
import { gerarToken } from "@/lib/franquia/jornada";
import { enviarNotificacaoNovoLead } from "@/lib/email";
import { getSystemConfig } from "@/lib/getConfig";

export const dynamic = "force-dynamic";

const sufixo = (t: string | null | undefined) => String(t || "").replace(/\D/g, "").slice(-9);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

async function avisarMatriz(titulo: string, mensagem: string, leadId: string) {
  const us = await prisma.user.findMany({ where: { role: "FRANQUEADORA", active: true }, select: { id: true } });
  if (us.length) await prisma.notification.createMany({ data: us.map((u) => ({ userId: u.id, titulo, mensagem, tipo: "franquia_jornada", link: `/dashboard/franquia-crm/${leadId}` })) }).catch(() => {});
}

export async function POST(req: Request) {
  const ip = getClientIpFromRequest(req);
  if (!checkRateLimit(ip, "franquia_cadastro_livre", 5, 10 * 60_000)) {
    return NextResponse.json({ error: "Muitas tentativas. Aguarde alguns minutos e tente novamente." }, { status: 429 });
  }
  const corpo = await req.json().catch(() => null);
  if (String(corpo?.site || "").trim()) return NextResponse.json({ ok: true }); // robô: finge sucesso
  const v = validarCadastro(corpo);
  if (!v.ok) return NextResponse.json({ error: v.erro }, { status: 400 });
  const c = v.dados;

  try {
    const candidatos = await prisma.franquiaLead.findMany({
      where: { OR: [{ email: c.email }, { telefone: { not: null } }] },
      select: { id: true, email: true, telefone: true, situacao: true, cadastroEm: true, contratoDocId: true, tokenPublico: true, linkExpiraEm: true },
    });
    const dup = candidatos.find((l) => l.email?.toLowerCase() === c.email || sufixo(l.telefone) === sufixo(c.telefone));
    const agora = new Date();
    let leadId: string;
    let origemTxt: string;

    if (dup && (dup.cadastroEm || dup.contratoDocId)) {
      // Já há cadastro/contrato: não altera nada, só registra e avisa.
      await prisma.franquiaNota.create({ data: { id: nanoid(), leadId: dup.id, tipo: "alerta", texto: `🔁 Enviou o cadastro de fechamento de novo pelo link livre (unidade "${c.nomeUnidade}", ${c.cidade}/${c.uf}). Os dados já cadastrados NÃO foram alterados; confira com o candidato se algo mudou.` } }).catch(() => {});
      await avisarMatriz("🔁 Cadastro de franquia reenviado", `${c.nome} enviou o cadastro de fechamento de novo. Nada foi alterado.`, dup.id);
      return NextResponse.json({ ok: true });
    }

    if (dup) {
      leadId = dup.id;
      origemTxt = "vinculado a um lead já existente";
      await prisma.franquiaLead.update({
        where: { id: dup.id },
        data: {
          cadastro: c as any, cadastroEm: agora, etapa: "cadastro_recebido", etapaChangedAt: agora, situacao: "ativo",
          email: c.email, telefone: c.telefone, cadenciaPausada: true, cadenciaProximoEm: null,
          tokenPublico: dup.tokenPublico || gerarToken(),
          ...(!dup.tokenPublico || !linkValido(dup.linkExpiraEm) ? { linkExpiraEm: novoPrazo(agora) } : {}),
        },
      });
    } else {
      leadId = nanoid();
      origemTxt = "novo lead criado";
      await prisma.franquiaLead.create({
        data: {
          id: leadId, nomeCompleto: c.nome, email: c.email, telefone: c.telefone, cidade: c.cidade, estado: c.uf,
          etapa: "cadastro_recebido", situacao: "ativo", origem: "cadastro_direto", optIn: true, leadFrio: false,
          etapaChangedAt: agora, cadastro: c as any, cadastroEm: agora, tokenPublico: gerarToken(), linkExpiraEm: novoPrazo(agora),
          cadenciaPausada: true, temperatura: "QUENTE",
        },
      });
    }

    await prisma.franquiaNota.create({ data: { id: nanoid(), leadId, tipo: "etapa", texto: `Cadastro de fechamento recebido pelo link livre (${origemTxt}). Unidade "${c.nomeUnidade}", ${c.cidade}/${c.uf}. Defina valor, região e forma de pagamento e envie o contrato.` } }).catch(() => {});
    await avisarMatriz("📝 Cadastro de franquia recebido", `${c.nome} preencheu o cadastro de fechamento (${c.cidade}/${c.uf}). Confira e envie o contrato.`, leadId);
    try {
      const cfg = await getSystemConfig();
      const base = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "https://sistema.smarterestagios.com.br").replace(/\/$/, "");
      if (cfg?.email) {
        await enviarNotificacaoNovoLead({
          destinatarioEmail: cfg.email, nomeContato: esc(c.nome), empresa: esc(`Franquia — cadastro de fechamento (${c.nomeUnidade})`),
          whatsapp: c.telefone, email: c.email, origemLabel: "cadastro de fechamento", leadUrl: `${base}/dashboard/franquia-crm/${leadId}`,
        });
      }
    } catch (e: any) { console.error("[franquia-cadastro-livre] aviso por e-mail falhou:", e?.message); }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("[franquia-cadastro-livre] erro:", e?.message);
    return NextResponse.json({ error: "Não foi possível enviar agora. Tente novamente em instantes." }, { status: 500 });
  }
}
