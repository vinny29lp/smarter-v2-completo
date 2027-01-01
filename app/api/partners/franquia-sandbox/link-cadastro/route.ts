/** POST — simulação do link pessoal. As URLs usam o domínio reservado .invalid e nunca abrem. */
import { entrar, mudar, responder } from "@/lib/franquia/sandbox";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const e = await entrar(req);
  if (e.erro) return e.erro;
  const id = e.alizoLeadId!;
  const { estado } = await mudar(id, (s) => ({ estado: { ...s, linkAt: s.linkAt ?? new Date().toISOString() } }));
  return responder({
    leadId: `lead_${id}`, alizoLeadId: id,
    materialUrl: `https://sandbox.invalid/franquia/p/${id}`,
    cadastroUrl: `https://sandbox.invalid/franquia/cadastro/${id}`,
    expiresAt: new Date(new Date(estado.linkAt!).getTime() + 30 * 86_400_000).toISOString(),
  });
}
