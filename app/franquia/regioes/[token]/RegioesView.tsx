"use client";
import { useCallback, useEffect, useState } from "react";

type ResumoUF = { uf: string; municipios: number; capacidade: number; ocupadas: number; vagas: number; livrePct: number };
type Muni = { codigoIbge: string; nome: string; uf: string; populacao: number | null; empresas: number | null; potencial: string; capacidade: number; ocupadas: number; vagas: number; situacao: string; disponibilidade: string };
type Bairro = { id: string; nome: string; tipo: string; populacao: number | null; pctDaCidade: number | null; status: string; rotulo: string };
type Ficha = Muni & { unidadesAtivas: number; reservasEmNegociacao: number; bairros: Bairro[]; subareasTipo: string | null };
type Busca = { tipo: "MUNICIPIO" | "SUBAREA"; codigoIbge: string; nome: string; municipio: string; uf: string; populacao: number | null };

const n = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR"));
const COR: Record<string, string> = { LIVRE: "bg-green-100 text-green-800 border-green-300", PARCIAL: "bg-amber-100 text-amber-800 border-amber-300", LOTADO: "bg-red-100 text-red-800 border-red-300", SEM_DADOS: "bg-slate-100 text-slate-600 border-slate-300" };
const COR_BAIRRO: Record<string, string> = { DISPONIVEL: "bg-green-100 text-green-800", OCUPADA: "bg-red-100 text-red-800", RESERVADA: "bg-amber-100 text-amber-800", SEM_VAGA: "bg-slate-100 text-slate-600" };

export default function RegioesView({ token }: { token: string }) {
  const api = useCallback(async (qs: string) => {
    const r = await fetch(`/api/public/franquia/regioes/${token}${qs}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Erro ao consultar.");
    return d;
  }, [token]);

  const [ufs, setUfs] = useState<ResumoUF[]>([]);
  const [total, setTotal] = useState<{ vagas: number; capacidade: number; ocupadas: number } | null>(null);
  const [uf, setUf] = useState("");
  const [munis, setMunis] = useState<Muni[]>([]);
  const [sit, setSit] = useState("");
  const [q, setQ] = useState("");
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<Busca[]>([]);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  useEffect(() => { api("").then((d) => { setUfs(d.ufs); setTotal(d.total); }).catch((e) => setErro(e.message)); }, [api]);

  useEffect(() => {
    if (!uf) { setMunis([]); return; }
    setCarregando(true);
    const t = setTimeout(() => {
      api(`?uf=${uf}&situacao=${sit}&q=${encodeURIComponent(q)}`).then((d) => setMunis(d.municipios)).catch((e) => setErro(e.message)).finally(() => setCarregando(false));
    }, 250);
    return () => clearTimeout(t);
  }, [api, uf, sit, q]);

  useEffect(() => {
    if (busca.trim().length < 2) { setAchados([]); return; }
    const t = setTimeout(() => { api(`?busca=${encodeURIComponent(busca.trim())}`).then((d) => setAchados(d.resultados)).catch(() => {}); }, 300);
    return () => clearTimeout(t);
  }, [api, busca]);

  const abrir = (codigo: string) => { setErro(""); api(`?codigo=${codigo}`).then(setFicha).catch((e) => setErro(e.message)); };

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="bg-[#0A1A40] text-white">
        <div className="mx-auto max-w-5xl px-4 py-6">
          <p className="text-xs font-black uppercase tracking-widest text-[#FAA419]">Franquia Smarter Estágios</p>
          <h1 className="mt-1 text-2xl font-extrabold md:text-3xl">Regiões disponíveis para franquia</h1>
          <p className="mt-1 text-sm text-white/75">Consulte em tempo real o que está livre, parcial ou indisponível. Cada unidade comporta 200 mil habitantes.</p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
            <span className="rounded-full bg-green-100 px-3 py-1 text-green-800">● Disponível</span>
            <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">● Parcialmente ocupada</span>
            <span className="rounded-full bg-red-100 px-3 py-1 text-red-800">● Indisponível</span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{erro}</p>}

        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <label className="text-sm font-bold text-slate-700">Buscar cidade ou bairro</label>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: Taubaté, Icaraí, Moema…" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
          {achados.length > 0 && (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {achados.map((a, i) => (
                <li key={`${a.codigoIbge}-${a.nome}-${i}`}>
                  <button onClick={() => abrir(a.codigoIbge)} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50">
                    <span><b>{a.nome}</b>{a.tipo === "SUBAREA" && <span className="text-slate-500"> · bairro/distrito de {a.municipio}</span>} <span className="text-slate-400">{a.uf}</span></span>
                    <span className="text-xs text-slate-500">{n(a.populacao)} hab.</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {total && (
          <section className="grid grid-cols-3 gap-3">
            {[["Vagas livres no Brasil", n(total.vagas)], ["Vagas já ocupadas", n(total.ocupadas)], ["Capacidade total", n(total.capacidade)]].map(([l, v]) => (
              <div key={l} className="rounded-2xl border border-slate-200 bg-white p-3 text-center">
                <p className="text-xl font-black text-[#0A1A40] md:text-3xl">{v}</p><p className="text-[11px] font-semibold text-slate-500 md:text-xs">{l}</p>
              </div>
            ))}
          </section>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-bold text-slate-700">Escolha o estado</p>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-9">
            {ufs.map((r) => (
              <button key={r.uf} onClick={() => { setUf(r.uf); setSit(""); setQ(""); }} className={`rounded-lg border px-2 py-2 text-center ${uf === r.uf ? "border-[#0A1A40] bg-[#0A1A40] text-white" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                <span className="block text-base font-black">{r.uf}</span>
                <span className={`block text-[10px] ${uf === r.uf ? "text-white/80" : "text-slate-500"}`}>{n(r.vagas)} vagas</span>
              </button>
            ))}
          </div>
        </section>

        {uf && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto text-lg font-black text-[#0A1A40]">Cidades de {uf}</h2>
              {[["", "Todas"], ["LIVRE", "Disponíveis"], ["PARCIAL", "Parciais"], ["LOTADO", "Indisponíveis"]].map(([v, l]) => (
                <button key={v} onClick={() => setSit(v)} className={`rounded-full border px-3 py-1 text-xs font-bold ${sit === v ? "border-[#0A1A40] bg-[#0A1A40] text-white" : "border-slate-300 text-slate-600"}`}>{l}</button>
              ))}
            </div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filtrar cidades de ${uf}`} className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <div className="mt-3 divide-y divide-slate-100">
              {carregando && <p className="py-4 text-center text-sm text-slate-500">Carregando…</p>}
              {!carregando && munis.length === 0 && <p className="py-4 text-center text-sm text-slate-500">Nenhuma cidade encontrada.</p>}
              {munis.slice(0, 200).map((m) => (
                <button key={m.codigoIbge} onClick={() => abrir(m.codigoIbge)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50">
                  <span className="min-w-0"><b className="block truncate text-sm text-slate-900">{m.nome}</b><span className="text-xs text-slate-500">{n(m.populacao)} hab. · {n(m.empresas)} empresas</span></span>
                  <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${COR[m.situacao]}`}>{m.disponibilidade}</span>
                </button>
              ))}
              {munis.length > 200 && <p className="py-3 text-center text-xs text-slate-500">Mostrando as 200 maiores. Use o filtro para achar outras.</p>}
            </div>
          </section>
        )}
      </div>

      {ficha && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 md:items-center" onClick={() => setFicha(null)}>
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 md:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-xl font-black text-[#0A1A40]">{ficha.nome} <span className="text-slate-400">{ficha.uf}</span></h2>
                <span className={`mt-1 inline-block rounded-full border px-3 py-1 text-xs font-bold ${COR[ficha.situacao]}`}>{ficha.disponibilidade}</span></div>
              <button onClick={() => setFicha(null)} className="rounded-lg bg-slate-100 px-3 py-1 text-sm font-bold">Fechar</button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
              {[["População", n(ficha.populacao)], ["Empresas", n(ficha.empresas)], ["Capacidade", `${ficha.capacidade} unid.`], ["Vagas livres", String(ficha.vagas)], ["Unidades ativas", String(ficha.unidadesAtivas)], ["Em negociação", String(ficha.reservasEmNegociacao)], ["Potencial", ficha.potencial === "ALTO" ? "Alto" : ficha.potencial === "MEDIO" ? "Médio" : "Baixo"]].map(([l, v]) => (
                <div key={l} className="rounded-xl bg-slate-50 p-3 text-center"><p className="text-base font-black text-[#0A1A40]">{v}</p><p className="text-[11px] text-slate-500">{l}</p></div>
              ))}
            </div>
            {ficha.bairros.length > 0 && (
              <>
                <h3 className="mt-5 text-sm font-black text-slate-700">{ficha.subareasTipo === "distrito" ? "Distritos" : "Bairros"} e situação</h3>
                <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {ficha.bairros.slice(0, 120).map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span className="min-w-0 truncate">{b.nome} <span className="text-xs text-slate-400">{n(b.populacao)} hab.{b.pctDaCidade != null ? ` · ${b.pctDaCidade}%` : ""}</span></span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${COR_BAIRRO[b.status] || ""}`}>{b.rotulo}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-4 text-[11px] text-slate-400">Disponibilidade sujeita a confirmação da Matriz no fechamento. Regiões “em negociação” já estão reservadas para outro candidato.</p>
          </div>
        </div>
      )}
      <p className="pb-8 pt-2 text-center text-xs text-slate-400">Smarter Estágios · informações atualizadas em tempo real</p>
    </main>
  );
}
