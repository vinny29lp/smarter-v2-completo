/**
 * POST /api/app/franquia-sdr/[id]
 * Body: { acao: "contato" | "email" | "respondeu" | "qualificar" | "reuniao" | "perdido", ... }
 *  contato   { canal: "whatsapp" | "ligacao" }  registra que o passo foi feito
 *  email     {}                                 envia o e-mail do passo e registra
 *  respondeu { observacao? }                    pausa a cadência
 *  qualificar{ capital?, prazo?, perfil?, dedicacao? }
 *  reuniao   { quando: ISO, duracaoMin?, formato?, link? }  (veja também /api/app/franquia-agenda)
 *  perdido   { motivo }
 * Só FRANQUEADORA.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { agendarReuniao } from "@/lib/franquia/agenda-db";
import { enviarEmailDoPasso, ErroSdr, marcarPerdido, marcarRespondeu, qualificar, registrarContato } from "@/lib/franquia/sdr/fila";

const CAPITAIS = ["ate_15k", "15k_30k", "30k_60k", "acima_60k", "nao_sei"];
const PRAZOS = ["ate_30d", "ate_90d", "ate_180d", "sem_prazo"];
const PERFIS = ["empreendedor", "ja_tem_empresa", "ex_funcionario", "investidor", "outro"];
const escolha = (v: unknown, lista: string[]) => (typeof v === "string" && lista.includes(v) ? v : undefined);

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.role !== "FRANQUEADORA") return NextResponse.json({ error: "Acesso restrito à Franqueadora" }, { status: 403 });

    const b = await req.json().catch(() => ({}));
    switch (b.acao) {
      case "contato": {
        if (b.canal !== "whatsapp" && b.canal !== "ligacao") return NextResponse.json({ error: "Canal inválido." }, { status: 400 });
        return NextResponse.json(await registrarContato(params.id, b.canal));
      }
      case "email":
        return NextResponse.json(await enviarEmailDoPasso(params.id));
      case "respondeu":
        await marcarRespondeu(params.id, typeof b.observacao === "string" ? b.observacao.slice(0, 300) : null);
        return NextResponse.json({ ok: true });
      case "qualificar":
        return NextResponse.json(
          await qualificar(params.id, {
            capital: escolha(b.capital, CAPITAIS) as never,
            prazo: escolha(b.prazo, PRAZOS) as never,
            perfil: escolha(b.perfil, PERFIS) as never,
            dedicacao: escolha(b.dedicacao, ["integral", "parcial"]) as never,
          }),
        );
      case "reuniao":
        return NextResponse.json({ ok: true, ...(await agendarReuniao(params.id, new Date(String(b.quando)), { duracaoMin: b.duracaoMin, formato: b.formato, link: b.link })) });
      case "perdido":
        await marcarPerdido(params.id, String(b.motivo || ""));
        return NextResponse.json({ ok: true });
      default:
        return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof ErroSdr) return NextResponse.json({ error: e.message }, { status: e.status });
    return handleApiError(e, "FRANQUIA_SDR_ACAO");
  }
}
