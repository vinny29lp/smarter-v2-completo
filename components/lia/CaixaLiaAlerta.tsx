"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

interface Item { id: string; contatoTipo: string; contatoNome: string | null; remetente: string; resumoIA: string | null; motivo: string | null }

/** Tela grande para o ADMIN: a Lia precisa de uma decisão humana. Reaparece a cada 20 min enquanto houver pendência. */
export function CaixaLiaAlerta() {
  const pathname = usePathname();
  const [dados, setDados] = useState<{ pendentes: number; itens: Item[] } | null>(null);
  const [ate, setAte] = useState(0);

  useEffect(() => {
    try { setAte(Number(sessionStorage.getItem("caixa_lia_adiar") || 0)); } catch {}
    let vivo = true;
    const buscar = () => fetch("/api/app/lia-caixa?resumo=1", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => { if (vivo && j) setDados(j); }).catch(() => {});
    buscar();
    const t = setInterval(buscar, 60_000);
    return () => { vivo = false; clearInterval(t); };
  }, []);

  if (!dados || dados.pendentes === 0 || pathname.startsWith("/dashboard/lia-caixa") || Date.now() < ate) return null;
  const adiar = () => { const v = Date.now() + 20 * 60_000; try { sessionStorage.setItem("caixa_lia_adiar", String(v)); } catch {} setAte(v); };

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-[#0f2a5e]/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl">
        <p className="text-xs font-black tracking-widest text-red-600">🚨 A LIA PRECISA DE VOCÊ</p>
        <h2 className="mt-1 text-2xl font-black text-[#0f2a5e]">{dados.pendentes} {dados.pendentes === 1 ? "mensagem espera" : "mensagens esperam"} uma decisão humana</h2>
        <p className="mt-1 text-sm text-slate-500">Pedidos de documento, perguntas que ela não sabe responder ou assuntos sensíveis. Você escreve (ou ajusta o rascunho dela), anexa o que precisar, e ela envia.</p>
        <div className="mt-4 space-y-2 max-h-72 overflow-y-auto">
          {dados.itens.map(i => (
            <div key={i.id} className="rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-bold text-slate-800">{i.contatoNome || i.remetente} <span className="text-xs font-semibold text-slate-400">· {i.contatoTipo}</span></p>
              <p className="text-sm text-slate-600 line-clamp-2">{i.resumoIA || i.motivo}</p>
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/dashboard/lia-caixa" className="rounded-xl bg-[#f5c400] px-6 py-3 text-sm font-black text-[#0f2a5e]">Responder agora</Link>
          <button onClick={adiar} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-600">Lembrar em 20 minutos</button>
        </div>
      </div>
    </div>
  );
}
