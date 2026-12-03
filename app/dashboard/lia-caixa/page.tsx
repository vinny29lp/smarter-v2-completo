"use client";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";

interface Item { id: string; createdAt: string; status: string; contatoTipo: string; contatoNome: string | null; remetente: string; assunto: string | null; texto: string; motivo: string | null; resumoIA: string | null; rascunhoIA: string | null; acaoLia: string | null; intencao: string | null; instituicaoId: string | null; respostaTexto: string | null; respostaPor: string | null; respostaEm: string | null; respostaAnexos: string[] | null }
interface Detalhe { item: Item; historico: { id: string; createdAt: string; status: string; texto: string; respostaTexto: string | null }[]; documentos: { id: string; nome: string; tipo: string }[]; ies: { id: string; name: string; convenioStatus: string } | null }

const ABAS: [string, string][] = [["AGUARDA_HUMANO", "🚨 Precisam de você"], ["RESOLVIDA_LIA", "🤖 Resolvidas pela Lia"], ["RESPONDIDA", "✅ Respondidas por você"], ["DESCARTADA", "🗑️ Descartadas"]];
const TIPO: Record<string, string> = { IES: "🏛️ IES", EMPRESA: "🏢 Empresa", ESTUDANTE: "🎓 Estudante", OUTRO: "❓ Desconhecido" };

export default function LiaCaixaPage() {
  const { data: session } = useSession();
  const admin = session?.user?.role === "FRANQUEADORA";
  const [aba, setAba] = useState("AGUARDA_HUMANO");
  const [itens, setItens] = useState<Item[]>([]);
  const [cont, setCont] = useState<Record<string, number>>({});
  const [sel, setSel] = useState<Detalhe | null>(null);
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [docs, setDocs] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const carregar = useCallback(async () => {
    const r = await fetch(`/api/app/lia-caixa?status=${aba}`, { cache: "no-store" });
    if (r.ok) { const j = await r.json(); setItens(j.itens); setCont(j.contagem || {}); }
  }, [aba]);
  useEffect(() => { if (admin) carregar(); }, [admin, carregar]);

  async function abrir(id: string) {
    setMsg(""); setArquivos([]); setDocs([]);
    const r = await fetch(`/api/app/lia-caixa/${id}`, { cache: "no-store" });
    if (!r.ok) return;
    const d: Detalhe = await r.json();
    setSel(d); setTexto(d.item.respostaTexto || d.item.rascunhoIA || "");
  }

  async function enviar() {
    if (!sel) return;
    setBusy(true); setMsg("");
    const f = new FormData();
    f.set("texto", texto); f.set("docs", JSON.stringify(docs));
    arquivos.forEach(a => f.append("arquivos", a));
    const r = await fetch(`/api/app/lia-caixa/${sel.item.id}/responder`, { method: "POST", body: f });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(j.error || "Não foi possível enviar."); return; }
    setMsg("✅ Resposta enviada.");
    setSel(null); await carregar();
  }

  async function marcar(status: "DESCARTADA" | "RESPONDIDA") {
    if (!sel) return;
    await fetch(`/api/app/lia-caixa/${sel.item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    setSel(null); await carregar();
  }

  async function statusIES(status: string) {
    if (!sel?.ies) return;
    const r = await fetch(`/api/app/instituicoes/${sel.ies.id}/convenio`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    setMsg(r.ok ? "Status do convênio atualizado." : "Não foi possível atualizar o status.");
    if (r.ok) setSel({ ...sel, ies: { ...sel.ies, convenioStatus: status } });
  }

  if (!admin) return <div className="py-20 text-center text-slate-500">Área restrita ao administrador.</div>;

  return (
    <div>
      <h1 className="text-2xl font-black text-slate-800">Caixa da Lia 📨</h1>
      <p className="text-sm text-slate-500 mt-1 mb-4">Tudo o que chega por e-mail e a Lia não resolve sozinha fica aqui. Você escreve, anexa documentos e ela envia.</p>
      <div className="flex gap-1 mb-4 bg-slate-100 rounded-xl p-1 w-fit flex-wrap">
        {ABAS.map(([k, l]) => (
          <button key={k} onClick={() => { setAba(k); setSel(null); }} className={`px-3 py-2 text-sm font-bold rounded-lg ${aba === k ? "bg-white text-[#0f2a5e] shadow-sm" : "text-slate-500"}`}>{l} {cont[k] ? <span className="ml-1 text-xs bg-slate-200 rounded-full px-1.5">{cont[k]}</span> : null}</button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-2 space-y-2">
          {itens.length === 0 && <div className="rounded-2xl bg-white border border-slate-100 p-8 text-center text-sm text-slate-400">Nada por aqui.</div>}
          {itens.map(i => (
            <button key={i.id} onClick={() => abrir(i.id)} className={`w-full text-left rounded-2xl border bg-white p-4 shadow-sm hover:border-[#0f2a5e] ${sel?.item.id === i.id ? "border-[#0f2a5e] ring-2 ring-[#0f2a5e]/10" : "border-slate-100"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0f2a5e]">{TIPO[i.contatoTipo] || i.contatoTipo}</span>
                <span className="text-[11px] text-slate-400">{new Date(i.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
              </div>
              <p className="font-semibold text-slate-800 text-sm mt-1 truncate">{i.contatoNome || i.remetente}</p>
              <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{i.resumoIA || i.texto}</p>
              {i.motivo && <p className="text-[11px] text-amber-700 mt-1">⚠️ {i.motivo}</p>}
            </button>
          ))}
        </div>

        <div className="lg:col-span-3">
          {!sel ? <div className="rounded-2xl bg-white border border-slate-100 p-10 text-center text-sm text-slate-400">Escolha uma mensagem para ver e responder.</div> : (
            <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm space-y-4">
              <div>
                <p className="text-xs font-bold text-[#0f2a5e]">{TIPO[sel.item.contatoTipo]} · {sel.item.contatoNome || "sem cadastro"}</p>
                <p className="text-sm text-slate-500">{sel.item.remetente}</p>
                {sel.item.assunto && <p className="font-bold text-slate-800 mt-1">{sel.item.assunto}</p>}
              </div>
              {sel.item.acaoLia && <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">🤖 {sel.item.acaoLia}</div>}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-700 whitespace-pre-wrap max-h-64 overflow-y-auto">{sel.item.texto}</div>
              {sel.item.resumoIA && <p className="text-xs text-slate-500"><b>Resumo da Lia:</b> {sel.item.resumoIA}</p>}

              {sel.ies && (
                <div className="rounded-xl border border-slate-200 p-3 text-sm flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-700">Convênio de {sel.ies.name}: {sel.ies.convenioStatus}</span>
                  {["JA_POSSUI", "FIRMADO", "PENDENTE", "CANCELADO"].filter(s => s !== sel.ies!.convenioStatus).map(s => (
                    <button key={s} onClick={() => statusIES(s)} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200">Marcar {s === "JA_POSSUI" ? "já possui" : s.toLowerCase()}</button>
                  ))}
                  <Link href={`/dashboard/ies/${sel.ies.id}`} className="text-xs font-bold text-[#0f2a5e] underline">Abrir cadastro da IES</Link>
                </div>
              )}

              {sel.historico.length > 0 && (
                <details className="text-xs text-slate-500"><summary className="cursor-pointer font-semibold">Conversas anteriores com esta pessoa ({sel.historico.length})</summary>
                  <div className="mt-2 space-y-2">{sel.historico.map(h => <div key={h.id} className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-400">{new Date(h.createdAt).toLocaleDateString("pt-BR")} · {h.status}</p><p className="line-clamp-3">{h.texto}</p>{h.respostaTexto && <p className="mt-1 text-[#0f2a5e]">Você: {h.respostaTexto}</p>}</div>)}</div>
                </details>
              )}

              {sel.item.status === "RESPONDIDA" && sel.item.respostaTexto ? (
                <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-sm text-blue-900"><b>Resposta enviada por {sel.item.respostaPor}:</b><p className="whitespace-pre-wrap mt-1">{sel.item.respostaTexto}</p>{sel.item.respostaAnexos?.length ? <p className="text-xs mt-1">📎 {sel.item.respostaAnexos.join(", ")}</p> : null}</div>
              ) : (
                <>
                  <div>
                    <label className="text-xs font-bold text-slate-500 uppercase">Sua resposta {sel.item.rascunhoIA && "(rascunho da Lia, edite à vontade)"}</label>
                    <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={7} className="mt-1 w-full rounded-xl border-2 border-slate-200 p-3 text-sm outline-none focus:border-[#0f2a5e]" placeholder="O que você quer responder?" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase">Anexos</label>
                    <input type="file" multiple onChange={e => setArquivos(Array.from(e.target.files || []))} className="block text-sm" />
                    {sel.documentos.length > 0 && (
                      <div className="flex flex-wrap gap-2">{sel.documentos.map(d => (
                        <label key={d.id} className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${docs.includes(d.id) ? "border-[#0f2a5e] bg-[#0f2a5e] text-white" : "border-slate-200 text-slate-600"}`}>
                          <input type="checkbox" className="hidden" checked={docs.includes(d.id)} onChange={() => setDocs(x => x.includes(d.id) ? x.filter(i => i !== d.id) : [...x, d.id])} />📎 {d.nome}
                        </label>))}</div>
                    )}
                  </div>
                  {msg && <p className="text-sm font-semibold text-[#0f2a5e]">{msg}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button disabled={busy || texto.trim().length < 3} onClick={enviar} className="rounded-xl bg-[#0f2a5e] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Enviando…" : "Enviar resposta"}</button>
                    <button onClick={() => marcar("RESPONDIDA")} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600">Já resolvi por fora</button>
                    <button onClick={() => marcar("DESCARTADA")} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-500">Descartar</button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
