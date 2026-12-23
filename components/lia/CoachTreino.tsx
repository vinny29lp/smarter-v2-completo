"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { rotaLiberadaNoTreino, naTelaDoPasso } from "@/lib/onboarding/regras";

interface Passo { id: string; titulo: string; lia: string; obrigatorio: boolean; tipo: "automatico" | "manual" | "pratica"; feito: boolean; detalhe?: string; como?: string[]; tarefa?: string; acao?: { rotulo: string; href: string } }
interface Resumo { empresas: number; leads: number; vagas: number; estudantes: number; candidaturas: number; contratos: number; instituicoes: number; colaboradores: number }
interface Estado { passos: Passo[]; concluido: boolean; mesAberto: boolean; resumoTreino: Resumo | null; conferidos?: string[] }

/** Coach da Lia: painel fixo nas telas reais durante o treinamento. Guia, pede a tarefa, confere e, no fim, apaga os dados de teste. */
export function CoachTreino() {
  const pathname = usePathname();
  const router = useRouter();
  const [barrado, setBarrado] = useState(false);
  const [e, setE] = useState<Estado | null>(null);
  const [aberto, setAberto] = useState(true);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const carregar = useCallback(async () => {
    const r = await fetch("/api/app/onboarding", { cache: "no-store" });
    if (r.ok) setE(await r.json());
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  // Aba de uma etapa que ainda não chegou: volta para a etapa atual.
  useEffect(() => {
    if (!e || rotaLiberadaNoTreino(pathname, e.passos)) return;
    setBarrado(true); setAberto(true);
    router.replace(e.passos.find(p => p.obrigatorio && !p.feito)?.acao?.href || "/onboarding");
  }, [e, pathname, router]);

  function duvida() { setAberto(false); window.dispatchEvent(new Event("lia:abrir")); }

  async function post(corpo: object) {
    setBusy(true); setMsg("");
    const r = await fetch("/api/app/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg(j.error || "Não foi possível concluir. Tente de novo.");
    else if (j.conferido === false) setMsg(j.mensagem || "");
    else if (j.conferido) setMsg("✅ " + (j.mensagem || "Conferido!"));
    await carregar();
    setBusy(false);
    return { ok: r.ok, j };
  }

  if (!e) return null;
  const obrig = e.passos.filter(p => p.obrigatorio);
  const feitos = obrig.filter(p => p.feito).length;
  const atual = obrig.find(p => !p.feito) || null;
  const naTela = !!atual?.acao && naTelaDoPasso(pathname, atual.acao.href);
  const perguntar = !!atual && atual.id !== "limpeza" && (atual.tipo === "manual" ? !atual.acao || naTela : !!e.conferidos?.includes(atual.id));

  async function liberar() {
    const { ok } = await post({ concluir: true });
    if (ok) window.location.href = e?.mesAberto ? "/dashboard/hoje" : "/dashboard/mes/abrir";
  }

  return (
    <div className="fixed bottom-36 md:bottom-20 right-4 left-4 md:left-auto md:w-[380px] z-[45] rounded-2xl border-2 border-[#0f2a5e] bg-white shadow-2xl">
      <button onClick={() => setAberto(a => !a)} className="w-full flex items-center justify-between gap-3 rounded-t-xl bg-[#0f2a5e] px-4 py-2.5 text-left text-white">
        <span className="text-xs font-bold tracking-wide text-[#f5c400]">LIA · TREINAMENTO {feitos}/{obrig.length}</span>
        <span className="text-xs">{aberto ? "Recolher ▾" : "Abrir ▴"}</span>
      </button>
      {aberto && (
        <div className="max-h-[55vh] md:max-h-[65vh] overflow-y-auto p-4 space-y-3">
          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-[#f5c400]" style={{ width: `${Math.round((feitos / obrig.length) * 100)}%` }} /></div>

          {!atual ? (
            <div className="space-y-2">
              <p className="font-bold text-green-700">Treinamento concluído! 🎉</p>
              <p className="text-sm text-slate-600">Tudo o que você criou no treino já foi apagado. Agora é só liberar o sistema.</p>
              <button disabled={busy} onClick={liberar} className="w-full rounded-xl bg-[#f5c400] px-4 py-2.5 text-sm font-black text-[#0f2a5e] disabled:opacity-50">Liberar meu sistema</button>
            </div>
          ) : (
            <>
              <p className="font-bold text-slate-800 text-sm">{atual.titulo}</p>
              <p className="text-sm text-slate-600 leading-relaxed"><span className="font-semibold text-[#0f2a5e]">Lia:</span> {atual.lia}</p>
              {atual.como && (
                <ul className="text-sm text-slate-600 list-disc pl-5 space-y-1">{atual.como.map((c, i) => <li key={i}>{c}</li>)}</ul>
              )}
              {atual.tarefa && <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900"><b>Sua tarefa:</b> {atual.tarefa}</div>}
              {atual.detalhe && <p className="text-xs text-amber-700">{atual.detalhe}</p>}
              {msg && <p className="text-xs font-semibold text-[#0f2a5e]">{msg}</p>}

              {barrado && <p className="text-xs text-amber-700">Essa aba vem mais adiante. Vamos terminar esta primeiro.</p>}

              <div className="flex flex-wrap gap-2">
                {atual.acao && !naTela && <Link href={atual.acao.href} className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:border-[#0f2a5e]">{atual.acao.rotulo} →</Link>}
                {atual.tipo === "automatico" && <Link href="/onboarding" className="rounded-xl bg-[#0f2a5e] px-3 py-2 text-sm font-bold text-white">Resolver no roteiro</Link>}
                {atual.tipo === "pratica" && atual.id !== "limpeza" && !perguntar && (
                  <button disabled={busy} onClick={() => post({ verificar: atual.id })} className="rounded-xl bg-[#0f2a5e] px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Conferir minha tarefa</button>
                )}
                {perguntar && (
                  <div className="w-full rounded-xl border border-[#0f2a5e]/20 bg-blue-50 p-3">
                    <p className="text-sm font-semibold text-[#0f2a5e]">Você entendeu como usar esta aba?</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button disabled={busy} onClick={async () => { const r = await post({ passo: atual.id }); if (r.ok) setBarrado(false); }} className="rounded-xl bg-[#0f2a5e] px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Sim, entendi</button>
                      <button onClick={duvida} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700">Tenho uma dúvida</button>
                    </div>
                  </div>
                )}
                {atual.id === "limpeza" && (
                  <div className="w-full space-y-2">
                    {e.resumoTreino && <p className="text-xs text-slate-500">Vou apagar: {e.resumoTreino.empresas} empresa(s), {e.resumoTreino.leads} lead(s), {e.resumoTreino.vagas} vaga(s), {e.resumoTreino.estudantes} estudante(s), {e.resumoTreino.candidaturas} candidatura(s), {e.resumoTreino.contratos} contrato(s), {e.resumoTreino.instituicoes} instituição(ões), {e.resumoTreino.colaboradores} colaborador(es).</p>}
                    <button disabled={busy} onClick={() => post({ limpar: true })} className="w-full rounded-xl bg-red-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Apagar dados de treino</button>
                  </div>
                )}
              </div>
            </>
          )}
          <p className="border-t border-slate-100 pt-2 text-[11px] text-slate-500">O sistema só é liberado ao final do treinamento completo. <Link href="/onboarding" className="font-semibold text-[#0f2a5e] underline">Ver roteiro</Link></p>
        </div>
      )}
    </div>
  );
}
