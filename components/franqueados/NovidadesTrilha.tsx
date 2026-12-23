"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

interface Item { id: string; nome: string; novidades: string[] }

/** A Lia conta para a Franqueadora o que as unidades novas avançaram desde a última vez. */
export function NovidadesTrilha() {
  const [itens, setItens] = useState<Item[]>([]);
  useEffect(() => {
    let vivo = true;
    const buscar = () => fetch("/api/app/franqueados/trilha", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => { if (vivo && j) setItens(j.itens || []); }).catch(() => {});
    buscar();
    const t = setInterval(buscar, 5 * 60_000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  if (itens.length === 0) return null;

  async function visto() {
    setItens([]);
    await fetch("/api/app/franqueados/trilha", { method: "POST" }).catch(() => {});
  }

  return (
    <div className="fixed top-16 right-4 left-4 md:left-auto md:w-[380px] z-50 rounded-2xl border-2 border-[#0f2a5e] bg-white shadow-2xl">
      <p className="rounded-t-xl bg-[#0f2a5e] px-4 py-2.5 text-xs font-bold tracking-wide text-[#f5c400]">LIA · NOVIDADES DAS UNIDADES NOVAS</p>
      <div className="max-h-[50vh] overflow-y-auto p-4 space-y-3">
        {itens.map(i => (
          <div key={i.id}>
            <p className="text-sm font-bold text-slate-800">{i.nome}</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{i.novidades.map(n => <li key={n}>{n}</li>)}</ul>
          </div>
        ))}
        <div className="flex gap-2">
          <Link href="/dashboard/franqueados" onClick={visto} className="rounded-xl bg-[#f5c400] px-4 py-2 text-sm font-black text-[#0f2a5e]">Ver a trilha</Link>
          <button onClick={visto} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600">Ok, já vi</button>
        </div>
      </div>
    </div>
  );
}
