import Link from "next/link";
import type { UnidadeImplantacao } from "@/lib/franquia/acompanhamento";

/** Aba Franqueados: a trilha de cada unidade nova, etapa por etapa. */
export function TrilhaImplantacao({ unidades }: { unidades: UnidadeImplantacao[] }) {
  if (unidades.length === 0) return null;
  return (
    <div className="mb-6 space-y-3">
      <h2 className="text-sm font-black uppercase tracking-wide text-[#0f2a5e]">Implantação de unidades novas</h2>
      {unidades.map(u => {
        const feitas = u.etapas.filter(e => e.feito).length;
        const atual = u.etapas.find(e => !e.feito);
        return (
          <div key={u.id} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-slate-800">{u.nome} <span className="font-normal text-slate-500">· {u.responsavel}</span></p>
              <p className="text-xs font-semibold text-slate-500">{atual ? `Agora: ${atual.titulo}` : "Trilha completa"} · {feitas}/{u.etapas.length}</p>
              <Link href={`/dashboard/franqueados/${u.id}`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:border-[#0f2a5e]">Gerenciar →</Link>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-[#f5c400]" style={{ width: `${Math.round((feitas / u.etapas.length) * 100)}%` }} /></div>
            <ol className="mt-3 grid gap-2 md:grid-cols-4">
              {u.etapas.map(e => (
                <li key={e.id} className={`rounded-xl border p-2.5 ${e.feito ? "border-green-200 bg-green-50" : e === atual ? "border-[#0f2a5e] bg-blue-50" : "border-slate-200"}`}>
                  <p className="text-xs font-bold text-slate-800">{e.feito ? "✓ " : ""}{e.titulo}</p>
                  {e.detalhe && <p className="mt-0.5 text-[11px] text-slate-500">{e.detalhe}</p>}
                </li>
              ))}
            </ol>
          </div>
        );
      })}
    </div>
  );
}
