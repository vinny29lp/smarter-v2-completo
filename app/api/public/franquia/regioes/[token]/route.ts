/**
 * GET /api/public/franquia/regioes/[token] — regiões disponíveis para venda de franquia (somente leitura).
 * Link do agente de vendas externo (Alizo). Sem login: o token na URL é a credencial (revogável na Matriz).
 *   (sem params)          → resumo por UF + total do Brasil
 *   ?uf=SP&situacao=LIVRE&q=tau → municípios da UF (situacao: LIVRE | PARCIAL | LOTADO)
 *   ?codigo=3550308       → ficha do município com bairros/distritos e status
 *   ?busca=icarai         → busca por cidade ou bairro
 * Nunca devolve nomes de franqueados/leads, contatos, valores nem estimativas financeiras.
 */
import { NextResponse } from "next/server";
import { checkRateLimit, getClientIpFromRequest } from "@/lib/rate-limit";
import { tokenRegioesValido } from "@/lib/territorio/linkPublico";
import { buscarRegiao, fichaRegiao, municipiosDaUF, resumoPorUF } from "@/lib/territorio/consulta";
import { fichaPublica, municipioPublico } from "@/lib/territorio/publico";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const SEM_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function GET(req: Request, { params }: { params: { token: string } }) {
  const ip = getClientIpFromRequest(req);
  if (!checkRateLimit(ip, "franquia_regioes", 60, 60_000)) return NextResponse.json({ error: "Muitas consultas. Aguarde um instante." }, { status: 429, headers: SEM_CACHE });
  if (!(await tokenRegioesValido(params.token))) return NextResponse.json({ error: "Link inválido ou revogado." }, { status: 404, headers: SEM_CACHE });

  try {
    const u = new URL(req.url);
    const busca = u.searchParams.get("busca");
    if (busca !== null) {
      const r = await buscarRegiao(busca.slice(0, 80));
      return NextResponse.json({ resultados: r }, { headers: SEM_CACHE });
    }
    const codigo = u.searchParams.get("codigo");
    if (codigo) {
      if (!/^\d{7}$/.test(codigo)) return NextResponse.json({ error: "Código inválido." }, { status: 400, headers: SEM_CACHE });
      const f = await fichaRegiao(codigo);
      if (!f) return NextResponse.json({ error: "Município não encontrado." }, { status: 404, headers: SEM_CACHE });
      return NextResponse.json(fichaPublica(f as any), { headers: SEM_CACHE });
    }
    const uf = (u.searchParams.get("uf") || "").toUpperCase();
    if (uf) {
      if (!/^[A-Z]{2}$/.test(uf)) return NextResponse.json({ error: "UF inválida." }, { status: 400, headers: SEM_CACHE });
      const sit = (u.searchParams.get("situacao") || "").toUpperCase();
      const municipios = await municipiosDaUF(uf, {
        q: (u.searchParams.get("q") || "").slice(0, 60) || undefined,
        situacao: ["LIVRE", "PARCIAL", "LOTADO"].includes(sit) ? sit : undefined,
        ordem: "populacao",
      });
      return NextResponse.json({ uf, municipios: municipios.map(municipioPublico) }, { headers: SEM_CACHE });
    }
    const resumo = await resumoPorUF();
    return NextResponse.json({ ufs: resumo.ufs, total: resumo.total }, { headers: SEM_CACHE });
  } catch (e: any) {
    console.error("[franquia-regioes] erro:", e?.message);
    return NextResponse.json({ error: "Não foi possível consultar agora." }, { status: 500, headers: SEM_CACHE });
  }
}
