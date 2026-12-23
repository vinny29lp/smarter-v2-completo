/**
 * GET  /api/app/onboarding — status do assistente de primeiro acesso da unidade (FRANQUEADO/FUNCIONARIO).
 * POST /api/app/onboarding — { passo } confirma um passo manual | { dados } salva dados da unidade | { concluir:true }.
 * A unidade vem SEMPRE da sessão. Só FRANQUEADO escreve; FUNCIONARIO apenas lê.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { statusPassos, PASSOS_MANUAIS, PASSOS_PRATICA, CHAVE_TREINO_INICIADO, chaveConferido, normalizarRegioes } from "@/lib/onboarding/regras";
import { verificarPratica, limparDadosTreino, resumoTreino, type Pratica } from "@/lib/onboarding/treino";
import { provisionarAlizoDaFranquia } from "@/lib/alizo/provisionar";

export const dynamic = "force-dynamic";

async function carregar(franchiseId: string) {
  const f: any = await prisma.franchise.findUnique({ where: { id: franchiseId } });
  if (!f) return null;
  const mapa = await prisma.alizoUnidade.findUnique({ where: { franchiseKey: franchiseId } }).catch(() => null);
  const regioes = normalizarRegioes(f.regioesAtuacao);
  const hoje = new Date();
  const abertura = await prisma.monthOpening.findUnique({
    where: { franchiseId_mes_ano: { franchiseId, mes: hoje.getMonth() + 1, ano: hoje.getFullYear() } }, select: { id: true },
  }).catch(() => null);
  const st = statusPassos({
    franchise: f, regioes, passosManuais: (f.onboardingPassos as any) || {}, alizoMapeada: !!mapa, mesAberto: !!abertura,
  });
  const iniciou = ((f.onboardingPassos as any) || {})[CHAVE_TREINO_INICIADO];
  const treinoDesde: Date | null = iniciou ? new Date(iniciou) : null;
  return { f, st, regioes, treinoDesde };
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = session.user.role || "";
    const franchiseId = (session.user as any).franchiseId as string | undefined;
    if (!["FRANQUEADO", "FUNCIONARIO"].includes(role) || !franchiseId || franchiseId === "FRANQUEADORA") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const c = await carregar(franchiseId);
    if (!c) return NextResponse.json({ error: "Unidade não encontrada" }, { status: 404 });
    const { f, st, regioes, treinoDesde } = c;
    const conferidos = [...PASSOS_PRATICA].filter(id => (f.onboardingPassos as any)?.[chaveConferido(id)]);
    const resumo = treinoDesde && !c.st.passos.find(p => p.id === "limpeza")?.feito ? await resumoTreino(franchiseId, treinoDesde).catch(() => null) : null;
    const mesAberto = !!st.passos.find(p => p.id === "abrir_mes")?.feito;
    return NextResponse.json({
      unidade: { nome: f.name, responsavel: f.responsavel, endereco: f.endereco, cep: f.cep, cidade: f.cidade, uf: f.uf, whatsapp: f.whatsapp, telefone: f.telefone },
      regioes, obrigatorio: !!f.onboardingObrigatorio, concluidoEm: f.onboardingConcluidoEm,
      podeEditar: role === "FRANQUEADO", mesAberto, treinoIniciadoEm: treinoDesde, resumoTreino: resumo, conferidos, ...st,
    });
  } catch (e) { return handleApiError(e, "ONBOARDING_GET"); }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const franchiseId = (session.user as any).franchiseId as string | undefined;
    if (session.user.role !== "FRANQUEADO" || !franchiseId || franchiseId === "FRANQUEADORA") {
      return NextResponse.json({ error: "Somente o franqueado da unidade conclui o assistente." }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));

    if (typeof body.passo === "string") {
      const pratica = PASSOS_PRATICA.has(body.passo) && body.passo !== "limpeza";
      if (!PASSOS_MANUAIS.has(body.passo) && !pratica) return NextResponse.json({ error: "Passo inválido." }, { status: 400 });
      // Uma etapa de cada vez: não dá para confirmar uma aba sem ter passado pelas anteriores.
      const ordem = await carregar(franchiseId);
      const vez = ordem?.st.passos.find(p => p.obrigatorio && !p.feito);
      if (!vez || vez.id !== body.passo) return NextResponse.json({ error: vez ? `Conclua antes: ${vez.titulo}.` : "O treinamento já foi concluído." }, { status: 409 });
      const atual: any = await prisma.franchise.findUnique({ where: { id: franchiseId }, select: { onboardingPassos: true } as any });
      if (pratica && !(atual?.onboardingPassos as any)?.[chaveConferido(body.passo)]) return NextResponse.json({ error: "Faça a tarefa e clique em Conferir antes de avançar." }, { status: 409 });
      const passos: any = { ...((atual?.onboardingPassos as any) || {}), [body.passo]: true };
      // Começar o treino marca o relógio: tudo criado a partir daqui é dado de treino e será apagado no final.
      if (body.passo === "compromisso" && !passos[CHAVE_TREINO_INICIADO]) passos[CHAVE_TREINO_INICIADO] = new Date().toISOString();
      await prisma.franchise.update({ where: { id: franchiseId }, data: { onboardingPassos: passos } as any });
    } else if (typeof body.verificar === "string") {
      if (!PASSOS_PRATICA.has(body.verificar) || body.verificar === "limpeza") return NextResponse.json({ error: "Passo inválido." }, { status: 400 });
      const c0 = await carregar(franchiseId);
      if (!c0?.treinoDesde) return NextResponse.json({ error: "Comece pelo primeiro passo (separar os 40 minutos)." }, { status: 409 });
      const r = await verificarPratica(franchiseId, body.verificar as Pratica, c0.treinoDesde);
      if (!r.ok) return NextResponse.json({ ok: false, conferido: false, mensagem: r.detalhe });
      const passos = { ...((c0.f.onboardingPassos as any) || {}), [chaveConferido(body.verificar)]: true };
      await prisma.franchise.update({ where: { id: franchiseId }, data: { onboardingPassos: passos } as any });
      const c1 = await carregar(franchiseId);
      return NextResponse.json({ ok: true, conferido: true, mensagem: r.detalhe, concluido: c1?.st.concluido ?? false });
    } else if (body.limpar === true) {
      const c0 = await carregar(franchiseId);
      if (!c0?.treinoDesde) return NextResponse.json({ error: "O treinamento ainda não começou." }, { status: 409 });
      const pendentes = c0.st.passos.filter(p => p.obrigatorio && p.id !== "limpeza" && !p.feito);
      if (pendentes.length > 0) return NextResponse.json({ error: "Falta concluir: " + pendentes.map(p => p.titulo).join("; ") }, { status: 409 });
      let apagados;
      try { apagados = await limparDadosTreino(franchiseId, c0.treinoDesde); }
      catch (e: any) { return NextResponse.json({ error: e?.message || "Não foi possível apagar os dados de treino." }, { status: 409 }); }
      const passos = { ...((c0.f.onboardingPassos as any) || {}), limpeza: true };
      await prisma.franchise.update({ where: { id: franchiseId }, data: { onboardingPassos: passos } as any });
      const c1 = await carregar(franchiseId);
      return NextResponse.json({ ok: true, apagados, concluido: c1?.st.concluido ?? false });
    } else if (body.dados && typeof body.dados === "object") {
      const d = body.dados;
      const s = (v: unknown, n: number) => (v === undefined ? undefined : String(v ?? "").trim().slice(0, n) || null);
      await prisma.franchise.update({
        where: { id: franchiseId },
        data: {
          endereco: s(d.endereco, 200), cep: s(d.cep, 12), whatsapp: s(d.whatsapp, 30), telefone: s(d.telefone, 30),
          ...(d.cidade ? { cidade: String(d.cidade).trim().slice(0, 80) } : {}),
          ...(d.uf ? { uf: String(d.uf).trim().toUpperCase().slice(0, 2) } : {}),
        },
      });
    } else if (body.concluir === true) {
      const c = await carregar(franchiseId);
      if (!c) return NextResponse.json({ error: "Unidade não encontrada" }, { status: 404 });
      if (!c.st.concluido) return NextResponse.json({ error: "Ainda há passos obrigatórios pendentes." }, { status: 409 });
      await prisma.franchise.update({ where: { id: franchiseId }, data: { onboardingConcluidoEm: new Date() } as any });
      // Libera o Sales: tenta conectar a unidade à Alizo agora (best-effort; o cron repete se falhar).
      await provisionarAlizoDaFranquia(franchiseId).catch(e => console.error("[onboarding] provisionar Alizo:", e?.message));
    } else {
      return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
    }
    const c = await carregar(franchiseId);
    return NextResponse.json({ ok: true, concluido: c?.st.concluido ?? false });
  } catch (e) { return handleApiError(e, "ONBOARDING_POST"); }
}
