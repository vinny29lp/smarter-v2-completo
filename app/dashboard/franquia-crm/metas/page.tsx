"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface Linha {
  id: string; escopo: string; chave: string; observacao: string | null; meta: number; vendidas: number; restante: number; pct: number;
  esperadoAteHoje: number; status: "batida" | "no_ritmo" | "atrasada" | "futura";
  necessidade: { reunioes: number; qualificados: number; leads: number };
  leadsAtivos: number; qualificados: number; reunioesMarcadas: number; vagasLivres: number;
}
interface Alvo { codigoIbge: string; nome: string; uf: string; score: number; motivo: string; vagas: number; leadsAtivos: number; empresas: number | null }
interface Painel {
  ano: number; brasil: Linha | null; ufs: Linha[]; avisos: string[]; vendasNoAno: number; ufsDisponiveis: string[];
  funil: { contagens: { leads: number; qualificados: number; reunioes: number; vendidos: number }; taxas: { leadParaQualificado: number; qualificadoParaReuniao: number; reuniaoParaVenda: number }; origem: Record<string, "observado" | "premissa"> };
  trafego: { anunciar: Alvo[]; naoAnunciar: Array<{ codigoIbge: string; nome: string; uf: string; leadsAtivos: number }> };
}

const STATUS = {
  batida: { txt: "🏆 Meta batida", cls: "bg-emerald-100 text-emerald-700", barra: "bg-emerald-500" },
  no_ritmo: { txt: "No ritmo", cls: "bg-blue-100 text-blue-700", barra: "bg-blue-600" },
  atrasada: { txt: "Atrasada", cls: "bg-red-100 text-red-700", barra: "bg-red-500" },
  futura: { txt: "Ainda não começou", cls: "bg-slate-100 text-slate-600", barra: "bg-slate-400" },
} as const;
const sel = "w-full border border-slate-200 rounded-lg px-3 py-2 text-sm";
const pct = (n: number) => `${Math.round(n * 100)}%`;

export default function MetasPage() {
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear() + (hoje.getMonth() === 11 ? 1 : 0));
  const [d, setD] = useState<Painel | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [tx, setTx] = useState<{ tl: string; tq: string; tr: string }>({ tl: "", tq: "", tr: "" });
  const [form, setForm] = useState({ escopo: "UF", chave: "", metaVendas: "", observacao: "" });

  const carregar = useCallback(async () => {
    const p = new URLSearchParams({ ano: String(ano) });
    (["tl", "tq", "tr"] as const).forEach((k) => { const v = parseFloat(tx[k].replace(",", ".")); if (v > 0 && v <= 100) p.set(k, String(v / 100)); });
    const r = await fetch(`/api/app/franquia-metas?${p}`);
    if (!r.ok) { setErro("Não foi possível carregar as metas."); return; }
    setD(await r.json()); setErro("");
  }, [ano, tx]);
  useEffect(() => { carregar(); }, [carregar]);

  async function post(corpo: Record<string, unknown>) {
    setAviso("");
    const r = await fetch("/api/app/franquia-metas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setAviso(j.error || "Não foi possível concluir."); return false; }
    await carregar();
    return true;
  }
  async function salvar() {
    const ok = await post({ acao: "salvar", escopo: form.escopo, chave: form.escopo === "UF" ? form.chave : null, ano, metaVendas: parseInt(form.metaVendas, 10), observacao: form.observacao });
    if (ok) setForm({ ...form, metaVendas: "", observacao: "" });
  }

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 mb-5">
        <div>
          <Link href="/dashboard/franquia-crm" className="text-xs text-blue-700 font-semibold">← CRM de Franquias</Link>
          <h1 className="text-2xl font-black text-slate-900">🎯 Metas por região</h1>
          <p className="text-sm text-slate-500 mt-0.5">Quantas franquias vender no ano, em cada estado, quanto falta e quantos leads isso exige.</p>
        </div>
        <select className="border border-slate-300 bg-white rounded-lg px-3 py-2 text-sm font-semibold" value={ano} onChange={(e) => setAno(parseInt(e.target.value, 10))}>
          {[2026, 2027, 2028, 2029].map((a) => <option key={a} value={a}>Meta de {a}</option>)}
        </select>
      </div>
      {aviso && <p className="text-sm text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2 mb-4">{aviso}</p>}
      {erro && <p className="text-sm text-red-600 mb-4">{erro}</p>}
      {d?.avisos.map((a) => <p key={a} className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-4">⚠️ {a}</p>)}

      {d && (
        <>
          {d.brasil ? <Cartao l={d.brasil} titulo="🇧🇷 Brasil" onRemover={() => post({ acao: "remover", id: d.brasil!.id })} grande /> : (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-5 mb-4 text-sm text-slate-500">Defina a meta do Brasil para {d.ano} no formulário abaixo. Vendas registradas em {d.ano}: <b>{d.vendasNoAno}</b>.</div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Definir meta de {d.ano}</p>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2 items-end">
              <label className="text-xs font-semibold text-slate-600">Onde
                <select className={sel + " mt-1"} value={form.escopo} onChange={(e) => setForm({ ...form, escopo: e.target.value })}><option value="UF">Um estado</option><option value="BRASIL">Brasil inteiro</option></select>
              </label>
              {form.escopo === "UF" ? (
                <label className="text-xs font-semibold text-slate-600">Estado
                  <select className={sel + " mt-1"} value={form.chave} onChange={(e) => setForm({ ...form, chave: e.target.value })}><option value="">Escolha…</option>{d.ufsDisponiveis.map((u) => <option key={u} value={u}>{u}</option>)}</select>
                </label>
              ) : <div />}
              <label className="text-xs font-semibold text-slate-600">Franquias a vender
                <input className={sel + " mt-1"} inputMode="numeric" value={form.metaVendas} onChange={(e) => setForm({ ...form, metaVendas: e.target.value.replace(/\D/g, "") })} />
              </label>
              <label className="text-xs font-semibold text-slate-600">Observação
                <input className={sel + " mt-1"} maxLength={300} value={form.observacao} onChange={(e) => setForm({ ...form, observacao: e.target.value })} />
              </label>
              <button onClick={salvar} disabled={!form.metaVendas || (form.escopo === "UF" && !form.chave)} className="bg-blue-900 text-white font-bold rounded-lg py-2 text-sm disabled:opacity-40">Salvar meta</button>
            </div>
            <p className="text-[11px] text-slate-500 mt-2">Salvar de novo para o mesmo lugar e ano atualiza a meta.</p>
          </div>

          {d.ufs.length > 0 && (
            <>
              <h2 className="text-lg font-black text-slate-900 mb-2">Metas por estado</h2>
              <div className="grid md:grid-cols-2 gap-3 mb-6">
                {d.ufs.map((l) => <Cartao key={l.id} l={l} titulo={l.chave} onRemover={() => post({ acao: "remover", id: l.id })} />)}
              </div>
            </>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Taxas do funil usadas nas contas</p>
            <p className="text-[11px] text-slate-500 mb-3">Com poucos leads/vendas no histórico (ainda há {d.funil.contagens.vendidos} venda{d.funil.contagens.vendidos === 1 ? "" : "s"}), o sistema usa uma premissa, marcada abaixo. Você pode trocar por outro valor para simular.</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {([["tl", "Lead → qualificado", "leadParaQualificado"], ["tq", "Qualificado → reunião", "qualificadoParaReuniao"], ["tr", "Reunião → venda", "reuniaoParaVenda"]] as const).map(([k, rot, c]) => (
                <label key={k} className="text-xs font-semibold text-slate-600">{rot} <span className={`ml-1 text-[10px] rounded px-1.5 py-0.5 ${d.funil.origem[c] === "observado" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{d.funil.origem[c] === "observado" ? "observado" : "premissa"}</span>
                  <div className="flex items-center gap-2 mt-1"><input className={sel} inputMode="decimal" placeholder={String(Math.round(d.funil.taxas[c] * 1000) / 10)} value={tx[k]} onChange={(e) => setTx({ ...tx, [k]: e.target.value })} /><span className="text-sm text-slate-500">%</span></div>
                  <span className="text-[11px] text-slate-400">em uso: {pct(d.funil.taxas[c])}</span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-slate-400 mt-2">Histórico (só leads que já foram trabalhados pelo SDR): {d.funil.contagens.leads} leads, {d.funil.contagens.qualificados} qualificados, {d.funil.contagens.reunioes} com reunião, {d.funil.contagens.vendidos} vendidos.</p>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <section className="bg-white rounded-2xl border border-slate-200 p-4">
              <h2 className="text-base font-black text-slate-900">📣 Onde anunciar no Meta Ads</h2>
              <p className="text-[11px] text-slate-500 mb-3">Cidades com vaga livre e mercado de pelo menos 1.000 empresas, com prioridade para onde há menos leads ativos. Baseado no Território e no CRM; não usa custo de anúncio.</p>
              <ol className="space-y-1.5">
                {d.trafego.anunciar.map((a, i) => (
                  <li key={a.codigoIbge} className="flex items-start gap-2 text-sm">
                    <span className="text-xs font-black text-slate-400 w-5 pt-0.5">{i + 1}</span>
                    <div><p className="font-bold text-slate-800">{a.nome}/{a.uf}</p><p className="text-[11px] text-slate-500">{a.motivo}</p></div>
                  </li>
                ))}
              </ol>
            </section>
            <section className="bg-white rounded-2xl border border-slate-200 p-4">
              <h2 className="text-base font-black text-slate-900">⛔ Tem lead, mas não tem vaga</h2>
              <p className="text-[11px] text-slate-500 mb-3">Não anuncie nessas cidades. Fale com o lead e ofereça outra região.</p>
              {d.trafego.naoAnunciar.length === 0 ? <p className="text-sm text-slate-500">Nenhuma cidade nessa situação.</p> : (
                <ul className="space-y-1.5">{d.trafego.naoAnunciar.map((r) => <li key={r.codigoIbge} className="text-sm flex justify-between"><span className="font-semibold text-slate-800">{r.nome}/{r.uf}</span><span className="text-slate-500">{r.leadsAtivos} lead{r.leadsAtivos === 1 ? "" : "s"}</span></li>)}</ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Cartao({ l, titulo, onRemover, grande }: { l: Linha; titulo: string; onRemover: () => void; grande?: boolean }) {
  const st = STATUS[l.status];
  const esp = l.meta ? Math.min(100, (l.esperadoAteHoje / l.meta) * 100) : 0;
  return (
    <div className={`bg-white rounded-2xl border border-slate-200 p-4 ${grande ? "mb-4" : ""}`}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h3 className={`${grande ? "text-xl" : "text-base"} font-black text-slate-900`}>{titulo}</h3>
        <span className={`text-[11px] font-bold rounded-full px-2 py-0.5 ${st.cls}`}>{st.txt}</span>
        <button onClick={onRemover} className="ml-auto text-xs text-slate-400 hover:text-red-600">remover</button>
      </div>
      <p className="text-sm text-slate-700"><b className="text-2xl font-black text-slate-900">{l.vendidas}</b> de <b>{l.meta}</b> vendidas · faltam <b>{l.restante}</b></p>
      <div className="relative h-2.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
        <div className={`h-full ${st.barra}`} style={{ width: `${l.pct}%` }} />
        {l.status !== "futura" && l.status !== "batida" && <div className="absolute top-0 h-full w-0.5 bg-slate-700" style={{ left: `${esp}%` }} title="Esperado até hoje" />}
      </div>
      <p className="text-[11px] text-slate-400 mt-1">Traço escuro: esperado até hoje se o ritmo fosse uniforme ({l.esperadoAteHoje.toLocaleString("pt-BR")}).</p>
      {l.restante > 0 && (
        <p className="text-xs text-slate-600 mt-2">Para vender as {l.restante} restantes: <b>{l.necessidade.reunioes}</b> reuniões, <b>{l.necessidade.qualificados}</b> leads qualificados, cerca de <b>{l.necessidade.leads.toLocaleString("pt-BR")}</b> leads novos.</p>
      )}
      <p className="text-[11px] text-slate-500 mt-2">Hoje: {l.leadsAtivos} leads ativos · {l.qualificados} qualificados · {l.reunioesMarcadas} reunião(ões) marcada(s) · {l.vagasLivres.toLocaleString("pt-BR")} vagas livres</p>
      {l.observacao && <p className="text-[11px] text-slate-500 mt-1">📝 {l.observacao}</p>}
    </div>
  );
}
