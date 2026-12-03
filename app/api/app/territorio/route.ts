/**
 * GET /api/app/territorio
 *   (sem params)        → resumo por UF + total do Brasil (alimenta o mapa)
 *   ?uf=SP&q=&situacao=&ordem=  → municípios da UF com capacidade, vagas e estimativas
 *   ?codigo=3550308     → ficha do município (com bairros/distritos e quem ocupa)
 *   ?busca=icarai       → busca por cidade ou bairro/distrito
 * Premissas da estimativa: ?pen=2&est=2&valor=140&custo=13
 * Só FRANQUEADORA.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { buscarRegiao, fichaRegiao, indicadoresNegocio, municipiosDaUF, pinosDoMapa, resumoPorUF } from "@/lib/territorio/consulta";
import { PREMISSAS_PADRAO, type PremissasMercado } from "@/lib/territorio/capacidade";

export const dynamic = "force-dynamic";

function num(v: string | null, padrao: number, min: number, max: number) {
  const n = Number(v);
  return v !== null && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.role !== "FRANQUEADORA") return NextResponse.json({ error: "Acesso restrito à Franqueadora" }, { status: 403 });

    const u = new URL(req.url);
    const premissas: PremissasMercado = {
      penetracaoPct: num(u.searchParams.get("pen"), PREMISSAS_PADRAO.penetracaoPct, 0, 100),
      estagiariosPorEmpresa: num(u.searchParams.get("est"), PREMISSAS_PADRAO.estagiariosPorEmpresa, 0, 50),
      valorMensal: num(u.searchParams.get("valor"), PREMISSAS_PADRAO.valorMensal, 0, 1000),
      custoPorEstagiario: num(u.searchParams.get("custo"), PREMISSAS_PADRAO.custoPorEstagiario, 0, 1000),
    };

    const busca = u.searchParams.get("busca");
    if (busca !== null) return NextResponse.json({ resultados: await buscarRegiao(busca.slice(0, 80)) });

    const codigo = u.searchParams.get("codigo");
    if (codigo) {
      const d = await fichaRegiao(codigo, premissas);
      if (!d) return NextResponse.json({ error: "Município não encontrado" }, { status: 404 });
      return NextResponse.json(d);
    }

    const uf = (u.searchParams.get("uf") || "").toUpperCase();
    if (uf) {
      if (!/^[A-Z]{2}$/.test(uf)) return NextResponse.json({ error: "UF inválida" }, { status: 400 });
      const municipios = await municipiosDaUF(uf, {
        q: u.searchParams.get("q") || undefined,
        situacao: u.searchParams.get("situacao") || undefined,
        ordem: u.searchParams.get("ordem") || undefined,
        premissas,
      });
      return NextResponse.json({ uf, municipios, premissas });
    }

    const [resumo, pinos, indicadores] = await Promise.all([resumoPorUF(), pinosDoMapa(), indicadoresNegocio()]);
    return NextResponse.json({ ...resumo, pinos, indicadores, premissas });
  } catch (e) {
    return handleApiError(e, "TERRITORIO_GET");
  }
}
