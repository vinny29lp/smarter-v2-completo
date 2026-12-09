"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MAPA_UF, MAPA_VIEWBOX } from "@/lib/territorio/ufMapa";
import { projetar } from "@/lib/territorio/projecao";
import { HABITANTES_POR_UNIDADE, projecaoRede } from "@/lib/territorio/capacidade";
import { fichaTexto } from "@/lib/territorio/ficha";

interface ResumoUF { uf: string; municipios: number; populacao: number; empresas: number; capacidade: number; ocupadas: number; vagas: number; livrePct: number }
interface Estimativa { empresasQueContratam: number; estagiarios: number; receitaMensal: number; resultadoMensal: number }
interface Linha {
  codigoIbge: string; nome: string; uf: string; populacao: number | null; empresas: number | null; pibMil: number | null;
  crescimentoPct: number | null; capacidade: number; ocupadas: number; vagas: number;
  situacao: "LIVRE" | "PARCIAL" | "LOTADO" | "SEM_DADOS"; potencial: "ALTO" | "MEDIO" | "BAIXO"; estimativa: Estimativa;
}
interface Ocupacao { id: string; tipo: string; bairro: string | null; observacao: string | null; franchiseId: string | null; leadId: string | null; quem: string }
type StatusSub = "DISPONIVEL" | "OCUPADA" | "RESERVADA" | "SEM_VAGA";
interface Sub { id: string; nome: string; tipo: string; populacao: number | null; pctDaCidade: number | null; status: StatusSub; quem?: string }
interface Ficha extends Linha { ocupacoes: Ocupacao[]; subareasTipo: string | null; subareasCoberturaPct: number | null; subareas: Sub[] }
interface Pino { codigoIbge: string; nome: string; uf: string; latitude: number; longitude: number; unidades: string[]; reservas: string[] }
interface Indicadores { valorMensalMedio: number; mesesMedios: number; ltvContrato: number; contratosAtivos: number; unidadesAtivas: number; contratosPorUnidade: number; franquiasVendidas: number; taxaMediaVendida: number | null }
interface Premissas { penetracaoPct: number; estagiariosPorEmpresa: number; valorMensal: number; custoPorEstagiario: number }
interface Busca { tipo: "MUNICIPIO" | "SUBAREA"; codigoIbge: string; subareaId?: string; nome: string; municipio: string; uf: string; populacao: number | null; subtipo?: string }

const n = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("pt-BR"));
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const compacto = (v: number) => (v >= 1e9 ? `${(v / 1e9).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} bi` : v >= 1e6 ? `${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : n(Math.round(v)));
const SIT: Record<string, { txt: string; cls: string }> = {
  LIVRE: { txt: "Livre", cls: "bg-green-100 text-green-700" },
  PARCIAL: { txt: "Vagas abertas", cls: "bg-amber-100 text-amber-700" },
  LOTADO: { txt: "Lotado", cls: "bg-slate-200 text-slate-600" },
  SEM_DADOS: { txt: "Sem dados", cls: "bg-slate-100 text-slate-400" },
};
const SUBST: Record<StatusSub, { txt: string; cls: string }> = {
  DISPONIVEL: { txt: "Disponível", cls: "bg-green-100 text-green-700" },
  OCUPADA: { txt: "Ocupada", cls: "bg-slate-200 text-slate-600" },
  RESERVADA: { txt: "Reservada", cls: "bg-amber-100 text-amber-700" },
  SEM_VAGA: { txt: "Sem vaga", cls: "bg-red-100 text-red-600" },
};
const POT: Record<string, string> = { ALTO: "bg-emerald-100 text-emerald-700", MEDIO: "bg-sky-100 text-sky-700", BAIXO: "bg-slate-100 text-slate-500" };

function corUF(r?: ResumoUF) {
  if (!r || r.capacidade === 0) return "#e2e8f0";
  const t = Math.min(1, r.livrePct / 100);
  return `hsl(152 55% ${90 - t * 30}%)`;
}

export default function TerritorioPage() {
  const [resumo, setResumo] = useState<{ ufs: ResumoUF[]; total: ResumoUF } | null>(null);
  const [pinos, setPinos] = useState<Pino[]>([]);
  const [ind, setInd] = useState<Indicadores | null>(null);
  const [uf, setUf] = useState("");
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [q, setQ] = useState("");
  const [sit, setSit] = useState("");
  const [ordem, setOrdem] = useState("populacao");
  const [prem, setPrem] = useState<Premissas>({ penetracaoPct: 2, estagiariosPorEmpresa: 2, valorMensal: 140, custoPorEstagiario: 13 });
  const [vendasAno, setVendasAno] = useState(24);
  const [taxa, setTaxa] = useState<number | null>(null);
  const [mesesVida, setMesesVida] = useState(60);
  const [abrirPrem, setAbrirPrem] = useState(false);
  const [ficha, setFicha] = useState<{ f: Ficha; subareaId?: string } | null>(null);
  const [hoverUF, setHoverUF] = useState("");
  const [hoverPino, setHoverPino] = useState<Pino | null>(null);
  const [erro, setErro] = useState("");
  const [sync, setSync] = useState("");
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<Busca[]>([]);
  const [abrirBusca, setAbrirBusca] = useState(false);
  const caixaBusca = useRef<HTMLDivElement>(null);

  const qs = useMemo(() => `pen=${prem.penetracaoPct}&est=${prem.estagiariosPorEmpresa}&valor=${prem.valorMensal}&custo=${prem.custoPorEstagiario}`, [prem]);

  const carregarResumo = useCallback(async () => {
    const r = await fetch(`/api/app/territorio?${qs}`);
    if (!r.ok) return setErro("Não foi possível carregar o território.");
    const d = await r.json();
    setResumo({ ufs: d.ufs, total: d.total });
    setPinos(d.pinos || []);
    setInd(d.indicadores || null);
  }, [qs]);

  const carregarUF = useCallback(async () => {
    if (!uf) return setLinhas([]);
    const p = new URLSearchParams({ uf, ordem, pen: String(prem.penetracaoPct), est: String(prem.estagiariosPorEmpresa), valor: String(prem.valorMensal), custo: String(prem.custoPorEstagiario) });
    if (q) p.set("q", q);
    if (sit) p.set("situacao", sit);
    const r = await fetch(`/api/app/territorio?${p}`);
    if (r.ok) setLinhas((await r.json()).municipios);
  }, [uf, q, sit, ordem, prem]);

  const abrirFicha = useCallback(async (codigo: string, subareaId?: string) => {
    const r = await fetch(`/api/app/territorio?codigo=${codigo}&${qs}`);
    if (r.ok) setFicha({ f: await r.json(), subareaId });
  }, [qs]);

  useEffect(() => { carregarResumo(); }, [carregarResumo]);
  useEffect(() => { const t = setTimeout(carregarUF, 200); return () => clearTimeout(t); }, [carregarUF]);

  useEffect(() => {
    if (busca.trim().length < 2) { setAchados([]); return; }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/app/territorio?busca=${encodeURIComponent(busca)}`);
      if (r.ok) setAchados((await r.json()).resultados);
    }, 250);
    return () => clearTimeout(t);
  }, [busca]);

  useEffect(() => {
    const fora = (e: MouseEvent) => { if (caixaBusca.current && !caixaBusca.current.contains(e.target as Node)) setAbrirBusca(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, []);

  async function sincronizar() {
    setSync("Ligando unidades aos municípios…");
    const r = await fetch("/api/app/territorio/sincronizar", { method: "POST" });
    const d = await r.json();
    setSync(r.ok ? `${d.criados} vínculo(s) criado(s).${d.semMunicipio?.length ? ` Sem município identificado: ${d.semMunicipio.join(", ")} — vincule à mão.` : ""}` : d.error || "Erro");
    carregarResumo(); carregarUF();
  }

  const porUF = useMemo(() => new Map((resumo?.ufs ?? []).map((r) => [r.uf, r])), [resumo]);
  const t = resumo?.total;
  const taxaUsada = taxa ?? ind?.taxaMediaVendida ?? 11000;
  const proj = useMemo(
    () => projecaoRede({ vendasAno, taxaFranquia: taxaUsada, contratosPorUnidade: ind?.contratosPorUnidade || 10, mesesVida }, t?.vagas ?? 0),
    [vendasAno, taxaUsada, ind, mesesVida, t],
  );
  const mercado = useMemo(() => {
    if (!t) return null;
    const empresas = (t.empresas * prem.penetracaoPct) / 100;
    const estagiarios = empresas * prem.estagiariosPorEmpresa;
    return { empresas, estagiarios, receitaMes: estagiarios * prem.valorMensal };
  }, [t, prem]);
  const verUF = hoverUF ? porUF.get(hoverUF) : uf ? porUF.get(uf) : undefined;
  const pinosProj = useMemo(() => pinos.map((p) => ({ p, pt: projetar(p.latitude, p.longitude) })).filter((x) => x.pt), [pinos]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 mb-4">
        <div>
          <Link href="/dashboard/franquia-crm" className="text-xs text-blue-700 font-semibold">← CRM de Franquias</Link>
          <h1 className="text-2xl font-black text-slate-900">🗺️ Território da Rede</h1>
          <p className="text-sm text-slate-500 mt-0.5">Regra do contrato: 1 unidade a cada {HABITANTES_POR_UNIDADE.toLocaleString("pt-BR")} habitantes, por bairro, cidade ou região.</p>
        </div>
        <button onClick={sincronizar} className="text-sm font-semibold border border-slate-300 bg-white rounded-lg px-3 py-2 hover:bg-slate-50">🔗 Ligar unidades ao mapa</button>
      </div>
      <LinkAgente />
      {sync && <p className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2 mb-3">{sync}</p>}
      {erro && <p className="text-sm text-red-600 mb-3">{erro}</p>}

      {/* Busca por cidade ou bairro */}
      <div ref={caixaBusca} className="relative mb-5">
        <input
          value={busca}
          onChange={(e) => { setBusca(e.target.value); setAbrirBusca(true); }}
          onFocus={() => setAbrirBusca(true)}
          placeholder="🔍 Digite a cidade ou o bairro do candidato (ex.: Icaraí, Mooca, Montes Claros)"
          className="w-full bg-white border-2 border-slate-200 focus:border-blue-700 outline-none rounded-2xl px-4 py-3 text-base shadow-sm"
        />
        {abrirBusca && busca.trim().length >= 2 && (
          <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-2xl shadow-xl max-h-96 overflow-y-auto">
            {achados.length === 0 && <p className="p-4 text-sm text-slate-500">Nada encontrado para “{busca}”.</p>}
            {achados.map((a) => (
              <button key={`${a.tipo}-${a.subareaId ?? a.codigoIbge}`} onClick={() => { abrirFicha(a.codigoIbge, a.subareaId); setAbrirBusca(false); }} className="w-full text-left px-4 py-2.5 hover:bg-blue-50 border-b border-slate-100 last:border-0 flex items-center justify-between gap-3">
                <span>
                  <span className="font-semibold text-slate-800">{a.nome}</span>
                  <span className="text-slate-500 text-sm"> {a.tipo === "SUBAREA" ? `· ${a.subtipo === "DISTRITO" ? "distrito" : "bairro"} de ${a.municipio}/${a.uf}` : `· cidade /${a.uf}`}</span>
                </span>
                <span className="text-xs text-slate-400 tabular-nums">{n(a.populacao)} hab.</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-5 gap-5">
        {/* MAPA */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Mapa do Brasil · unidades e vagas</p>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-900" /> Unidade</span>
              <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500" /> Reservada</span>
            </div>
          </div>
          <svg viewBox={MAPA_VIEWBOX} className="w-full h-auto" role="img" aria-label="Mapa do Brasil com as unidades da rede">
            {Object.entries(MAPA_UF).map(([sigla, g]) => (
              <path
                key={sigla} d={g.d} fill={corUF(porUF.get(sigla))}
                stroke={uf === sigla ? "#1e3a8a" : "#fff"} strokeWidth={uf === sigla ? 2.5 : 1}
                className="cursor-pointer transition-opacity hover:opacity-80"
                onMouseEnter={() => setHoverUF(sigla)} onMouseLeave={() => setHoverUF("")}
                onClick={() => setUf(sigla)}
              />
            ))}
            {Object.entries(MAPA_UF).map(([sigla, g]) => (
              <text key={sigla} x={g.cx} y={g.cy} fontSize="11" fontWeight="700" textAnchor="middle" fill="#334155" opacity="0.7" pointerEvents="none">{sigla}</text>
            ))}
            {pinosProj.map(({ p, pt }) => {
              const reservaSo = p.unidades.length === 0;
              return (
                <g key={p.codigoIbge} transform={`translate(${pt!.x} ${pt!.y})`} className="cursor-pointer"
                  onMouseEnter={() => setHoverPino(p)} onMouseLeave={() => setHoverPino(null)} onClick={(e) => { e.stopPropagation(); abrirFicha(p.codigoIbge); }}>
                  <path d="M0 0 C -9 -12 -9 -24 0 -24 C 9 -24 9 -12 0 0 Z" fill={reservaSo ? "#f59e0b" : "#1e3a8a"} stroke="#fff" strokeWidth="1.5" />
                  <circle cx="0" cy="-16" r="3.2" fill="#fff" />
                  <title>{p.nome}/{p.uf}</title>
                </g>
              );
            })}
          </svg>
          <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-1">
            <span>Poucas vagas</span>
            <span className="h-2 flex-1 rounded" style={{ background: "linear-gradient(90deg, hsl(152 55% 90%), hsl(152 55% 30%))" }} />
            <span>Muitas vagas</span>
          </div>
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm min-h-[64px]">
            {hoverPino ? (
              <>
                <p className="font-bold text-slate-800">📍 {hoverPino.nome}/{hoverPino.uf}</p>
                {hoverPino.unidades.length > 0 && <p className="text-slate-600">Unidade: {hoverPino.unidades.join(", ")}</p>}
                {hoverPino.reservas.length > 0 && <p className="text-amber-700">Reservada para: {hoverPino.reservas.join(", ")}</p>}
              </>
            ) : verUF ? (
              <>
                <p className="font-bold text-slate-800">{verUF.uf} · {n(verUF.municipios)} municípios</p>
                <p className="text-slate-600">{n(verUF.populacao)} habitantes · {n(verUF.empresas)} empresas</p>
                <p className="text-slate-600">Cabem <b>{n(verUF.capacidade)}</b> unidades · <b>{n(verUF.ocupadas)}</b> ocupadas · <b className="text-green-700">{n(verUF.vagas)}</b> livres</p>
              </>
            ) : (
              <p className="text-slate-500">Passe o mouse num estado ou num pino. Clique no pino para abrir a ficha da região.</p>
            )}
          </div>
        </div>

        {/* NÚMEROS DA REDE */}
        <div className="lg:col-span-2 space-y-4">
          {t && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Unidades que ainda podem ser implantadas</p>
              <p className="text-4xl font-black text-green-600 leading-none">{n(t.vagas)}</p>
              <p className="text-sm text-slate-600 mt-1">de {n(t.capacidade)} que cabem no Brasil · {n(t.ocupadas)} já ocupadas ({t.livrePct}% livre)</p>
            </div>
          )}

          {mercado && t && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Tamanho do mercado</p>
                <button onClick={() => setAbrirPrem((v) => !v)} className="text-xs font-semibold text-blue-700 underline">Premissas</button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <Num l="Empresas no Brasil" v={compacto(t.empresas)} />
                <Num l={`Contratando (${prem.penetracaoPct}%)`} v={compacto(mercado.empresas)} />
                <Num l="Estagiários potenciais" v={compacto(mercado.estagiarios)} />
                <Num l="Receita potencial/mês" v={`R$ ${compacto(mercado.receitaMes)}`} />
              </div>
              {abrirPrem && (
                <div className="grid grid-cols-2 gap-2 mt-3 rounded-xl bg-slate-50 p-3 text-xs">
                  {([
                    ["penetracaoPct", "% de empresas que contratam"],
                    ["estagiariosPorEmpresa", "Estagiários por empresa"],
                    ["valorMensal", "Valor mensal por estagiário (R$)"],
                    ["custoPorEstagiario", "Custo por estagiário (R$)"],
                  ] as const).map(([k, l]) => (
                    <label key={k} className="block">
                      <span className="text-slate-500">{l}</span>
                      <input type="number" min={0} step="any" value={prem[k]} onChange={(e) => setPrem({ ...prem, [k]: Number(e.target.value) })} className="mt-1 w-full border border-slate-200 rounded-lg px-2 py-1" />
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Projeção anual por vendas de franquia</p>
            <label className="block text-sm mb-2">
              <span className="flex justify-between text-slate-600"><span>Unidades vendidas por ano</span><b className="text-blue-900">{vendasAno}</b></span>
              <input type="range" min={1} max={120} value={vendasAno} onChange={(e) => setVendasAno(Number(e.target.value))} className="w-full accent-blue-900" />
            </label>
            <label className="block text-xs mb-3">
              <span className="text-slate-500">Taxa de franquia média (R$){taxa === null && ind?.taxaMediaVendida ? " — média das vendidas" : ""}</span>
              <input type="number" min={0} value={taxaUsada} onChange={(e) => setTaxa(Number(e.target.value))} className="mt-1 w-full border border-slate-200 rounded-lg px-2 py-1" />
            </label>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <Num l="Taxas de franquia no ano" v={brl(proj.receitaTaxasAno)} />
              <Num l="Receita do ano 1" v={brl(proj.receitaAno1)} />
              <Num l="Receita anual em regime" v={brl(proj.receitaAnualRegime)} />
              <Num l="Anos para ocupar as vagas" v={proj.anosParaPreencher === null ? "—" : n(proj.anosParaPreencher)} />
            </div>
            <p className="text-[11px] text-slate-500 mt-2">Ano 1 considera as unidades vendidas ao longo do ano (6 meses de recorrência em média). Recorrência por unidade: R$ 250 de sistema + R$ 13 × {ind?.contratosPorUnidade || 10} contratos = {brl(proj.recorrenciaMensalPorUnidade)}/mês.</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">LTV médio do negócio</p>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <Num l="LTV do contrato de estágio" v={ind ? brl(ind.ltvContrato) : "—"} />
              <Num l="LTV da unidade p/ a Smarter" v={brl(proj.ltvUnidade)} />
            </div>
            {ind && (
              <p className="text-[11px] text-slate-500 mt-2">
                Contrato: média real de {brl(ind.valorMensalMedio)}/mês × {n(ind.mesesMedios)} meses de duração prevista ({n(ind.contratosAtivos)} ativos em {n(ind.unidadesAtivas)} unidades). Unidade: taxa + recorrência × {mesesVida} meses.
              </p>
            )}
            <label className="block text-xs mt-2">
              <span className="text-slate-500">Permanência da unidade na rede (meses)</span>
              <input type="number" min={1} value={mesesVida} onChange={(e) => setMesesVida(Number(e.target.value))} className="mt-1 w-full border border-slate-200 rounded-lg px-2 py-1" />
            </label>
          </div>
          <p className="text-[11px] text-slate-500 px-1">Projeções são exemplos condicionados às premissas, sem garantia de faturamento, lucro ou retorno. Fontes: IBGE (Censo 2022, CEMPRE) e dados do próprio sistema.</p>
        </div>
      </div>

      {/* Municípios do estado */}
      <div className="mt-5 bg-white rounded-2xl border border-slate-200 p-4">
        {!uf ? (
          <p className="text-sm text-slate-500 text-center py-4">Clique em um estado no mapa para listar os municípios, ou use a busca acima.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 items-center mb-3">
              <h2 className="text-lg font-black text-slate-900 mr-2">{uf}</h2>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar município" className="border border-slate-200 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-[140px]" />
              <select value={sit} onChange={(e) => setSit(e.target.value)} className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm">
                <option value="">Todas as situações</option>
                <option value="LIVRE">Livres</option>
                <option value="PARCIAL">Com vagas abertas</option>
                <option value="LOTADO">Lotados</option>
              </select>
              <select value={ordem} onChange={(e) => setOrdem(e.target.value)} className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm">
                <option value="populacao">Mais habitantes</option>
                <option value="empresas">Mais empresas</option>
                <option value="vagas">Mais vagas</option>
                <option value="resultado">Maior resultado/unidade</option>
                <option value="nome">Nome</option>
              </select>
              <button onClick={() => setUf("")} className="text-xs text-slate-500 underline">limpar</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b">
                    <th className="py-2 pr-2">Município</th>
                    <th className="pr-2 text-right">Habitantes</th>
                    <th className="pr-2 text-right">Empresas</th>
                    <th className="pr-2 text-right">Cresc./ano</th>
                    <th className="pr-2 text-center">Vagas</th>
                    <th className="pr-2">Situação</th>
                    <th className="pr-2">Potencial</th>
                    <th className="text-right">Resultado/unid.</th>
                  </tr>
                </thead>
                <tbody>
                  {linhas.slice(0, 300).map((l) => (
                    <tr key={l.codigoIbge} onClick={() => abrirFicha(l.codigoIbge)} className="border-b border-slate-100 hover:bg-blue-50/50 cursor-pointer">
                      <td className="py-2 pr-2 font-semibold text-slate-800">{l.nome}</td>
                      <td className="pr-2 text-right tabular-nums">{n(l.populacao)}</td>
                      <td className="pr-2 text-right tabular-nums">{n(l.empresas)}</td>
                      <td className={`pr-2 text-right tabular-nums ${l.crescimentoPct !== null && l.crescimentoPct < 0 ? "text-red-500" : "text-slate-600"}`}>{l.crescimentoPct === null ? "—" : `${l.crescimentoPct.toLocaleString("pt-BR")}%`}</td>
                      <td className="pr-2 text-center tabular-nums">{l.vagas}/{l.capacidade}</td>
                      <td className="pr-2"><span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${SIT[l.situacao].cls}`}>{SIT[l.situacao].txt}</span></td>
                      <td className="pr-2"><span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${POT[l.potencial]}`}>{l.potencial === "MEDIO" ? "Médio" : l.potencial === "ALTO" ? "Alto" : "Baixo"}</span></td>
                      <td className="text-right tabular-nums">{brl(l.estimativa.resultadoMensal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {linhas.length === 0 && <p className="text-sm text-slate-500 py-6 text-center">Nenhum município com esse filtro.</p>}
              {linhas.length > 300 && <p className="text-xs text-slate-500 pt-2">Mostrando os 300 primeiros de {linhas.length}. Use o filtro para achar um município.</p>}
            </div>
          </>
        )}
      </div>

      {ficha && <PainelFicha ficha={ficha.f} subareaId={ficha.subareaId} onClose={() => setFicha(null)} onChanged={() => { abrirFicha(ficha.f.codigoIbge, ficha.subareaId); carregarUF(); carregarResumo(); }} />}
    </div>
  );
}

function PainelFicha({ ficha, subareaId, onClose, onChanged }: { ficha: Ficha; subareaId?: string; onClose: () => void; onChanged: () => void }) {
  const [unidades, setUnidades] = useState<{ id: string; name: string }[]>([]);
  const [leads, setLeads] = useState<{ id: string; nomeCompleto: string }[]>([]);
  const [alvo, setAlvo] = useState("");
  const [bairro, setBairro] = useState("");
  const [filtro, setFiltro] = useState("");
  const [msg, setMsg] = useState("");
  const [copiado, setCopiado] = useState("");
  const destaque = useRef<HTMLLIElement>(null);

  useEffect(() => {
    fetch("/api/app/franqueados?limit=50").then((r) => r.json()).then((d) => setUnidades((d.franqueados || []).map((f: { id: string; name: string }) => ({ id: f.id, name: f.name })))).catch(() => {});
    fetch("/api/app/franquia-crm").then((r) => r.json()).then((d) => setLeads((d.leads || []).filter((l: { situacao: string }) => l.situacao === "ativo").map((l: { id: string; nomeCompleto: string }) => ({ id: l.id, nomeCompleto: l.nomeCompleto })))).catch(() => {});
  }, []);

  useEffect(() => {
    if (subareaId) {
      const s = ficha.subareas.find((x) => x.id === subareaId);
      if (s) setBairro(s.nome);
      setTimeout(() => destaque.current?.scrollIntoView({ block: "center" }), 150);
    }
  }, [subareaId, ficha.subareas]);

  async function vincular(forcar = false) {
    if (!alvo) return;
    const [tipo, id] = alvo.split(":");
    const r = await fetch("/api/app/territorio/ocupacao", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ codigoIbge: ficha.codigoIbge, [tipo === "u" ? "franchiseId" : "leadId"]: id, bairro: bairro || undefined, forcar }),
    });
    const d = await r.json();
    if (r.status === 409 && d.codigo === "CAPACIDADE_CHEIA") {
      if (confirm(`${d.error}`)) return vincular(true);
      return;
    }
    if (!r.ok) return setMsg(d.error || "Erro ao vincular");
    setMsg(""); setAlvo(""); setBairro(""); onChanged();
  }

  async function remover(id: string) {
    if (!confirm("Remover este vínculo?")) return;
    await fetch(`/api/app/territorio/ocupacao?id=${id}`, { method: "DELETE" });
    onChanged();
  }

  async function copiar(sub?: Sub) {
    const texto = fichaTexto({ ...ficha, subarea: sub ? { nome: sub.nome, tipo: sub.tipo, populacao: sub.populacao, pctDaCidade: sub.pctDaCidade, status: sub.status, quem: sub.quem } : undefined });
    try { await navigator.clipboard.writeText(texto); setCopiado(sub?.id ?? "cidade"); setTimeout(() => setCopiado(""), 2500); } catch { setMsg("Não foi possível copiar. Selecione o texto manualmente."); }
  }

  const e = ficha.estimativa;
  const subs = ficha.subareas.filter((s) => !filtro || s.nome.toLowerCase().includes(filtro.toLowerCase()));
  const tipoSub = ficha.subareasTipo === "DISTRITO" ? "Distritos" : "Bairros";

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex justify-end" onClick={onClose}>
      <div className="bg-white w-full max-w-lg h-full overflow-y-auto p-5 shadow-2xl" onClick={(ev) => ev.stopPropagation()}>
        <div className="flex items-start justify-between mb-3">
          <div>
            <h2 className="text-xl font-black text-slate-900">{ficha.nome} <span className="text-slate-400 font-semibold">/{ficha.uf}</span></h2>
            <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${SIT[ficha.situacao].cls}`}>{SIT[ficha.situacao].txt}</span>
          </div>
          <button onClick={onClose} className="text-2xl text-slate-400 leading-none">×</button>
        </div>
        <button onClick={() => copiar()} className="w-full mb-4 border-2 border-blue-900 text-blue-900 font-bold rounded-lg py-2 text-sm hover:bg-blue-50">
          {copiado === "cidade" ? "✅ Ficha copiada" : "📋 Copiar ficha da cidade para a negociação"}
        </button>

        <div className="grid grid-cols-2 gap-2 text-sm mb-4">
          <Num l="Habitantes" v={n(ficha.populacao)} />
          <Num l="Empresas" v={n(ficha.empresas)} />
          <Num l="PIB" v={ficha.pibMil ? `R$ ${compacto(ficha.pibMil * 1000)}` : "—"} />
          <Num l="Crescimento/ano" v={ficha.crescimentoPct === null ? "—" : `${ficha.crescimentoPct.toLocaleString("pt-BR")}%`} />
          <Num l="Cabem" v={`${ficha.capacidade} unidade(s)`} />
          <Num l="Vagas livres" v={`${ficha.vagas} de ${ficha.capacidade}`} />
        </div>

        <div className="rounded-xl bg-emerald-50 p-3 text-sm mb-4">
          <p className="font-bold text-emerald-900 mb-1">Se uma unidade ficar aqui (estimativa)</p>
          <p className="text-emerald-900">~{n(e.empresasQueContratam)} empresas contratando · ~{n(e.estagiarios)} estagiários</p>
          <p className="text-emerald-900">Receita {brl(e.receitaMensal)}/mês · resultado bruto <b>{brl(e.resultadoMensal)}</b>/mês</p>
          <p className="text-[11px] text-emerald-800/70 mt-1">Exemplo condicionado às premissas da tela; sem garantia de faturamento.</p>
        </div>

        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Quem ocupa</h3>
        {ficha.ocupacoes.length === 0 && <p className="text-sm text-slate-500 mb-3">Ninguém ainda. Região livre.</p>}
        <ul className="space-y-2 mb-4">
          {ficha.ocupacoes.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <div>
                <p className="font-semibold text-slate-800">{o.quem}{o.bairro ? ` · ${o.bairro}` : ""}</p>
                <p className="text-[11px] text-slate-500">{o.tipo === "RESERVADA" ? "Reservada (em negociação)" : "Unidade ativa"}{o.observacao ? ` · ${o.observacao}` : ""}</p>
              </div>
              <button onClick={() => remover(o.id)} className="text-xs text-red-600 font-semibold">Remover</button>
            </li>
          ))}
        </ul>

        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Vincular ou reservar</h3>
        <select value={alvo} onChange={(ev) => setAlvo(ev.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm mb-2">
          <option value="">Escolha…</option>
          <optgroup label="Unidades da rede">{unidades.map((u) => <option key={u.id} value={`u:${u.id}`}>{u.name}</option>)}</optgroup>
          <optgroup label="Reservar para um lead">{leads.map((l) => <option key={l.id} value={`l:${l.id}`}>{l.nomeCompleto}</option>)}</optgroup>
        </select>
        <input value={bairro} onChange={(ev) => setBairro(ev.target.value)} list="lista-subareas" placeholder={`${ficha.subareas.length ? "Escolha o bairro/distrito" : "Bairro"} (vazio = cidade toda)`} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm mb-2" />
        <datalist id="lista-subareas">{ficha.subareas.map((s) => <option key={s.id} value={s.nome} />)}</datalist>
        {msg && <p className="text-sm text-red-600 mb-2">{msg}</p>}
        <button onClick={() => vincular()} disabled={!alvo} className="w-full bg-blue-900 text-white font-bold rounded-lg py-2 text-sm disabled:opacity-40 mb-5">Salvar vínculo</button>

        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">{ficha.subareas.length ? `${tipoSub} do município` : "Bairros"}</h3>
        {ficha.subareas.length === 0 ? (
          <p className="text-sm text-slate-500">O IBGE não publicou divisão por bairro ou distrito para este município. Digite o bairro à mão no campo acima ao vincular.</p>
        ) : (
          <>
            <p className="text-[11px] text-slate-500 mb-2">
              {ficha.subareas.length} {tipoSub.toLowerCase()} · Censo 2022{ficha.subareasCoberturaPct !== null && ficha.subareasCoberturaPct < 95 ? ` · cobrem ${ficha.subareasCoberturaPct}% da população (divisão parcial do IBGE)` : ""}
            </p>
            <input value={filtro} onChange={(ev) => setFiltro(ev.target.value)} placeholder="Filtrar bairro" className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm mb-2" />
            <ul className="space-y-1.5">
              {subs.slice(0, 200).map((s) => (
                <li key={s.id} ref={s.id === subareaId ? destaque : undefined} className={`rounded-lg border px-3 py-2 text-sm ${s.id === subareaId ? "border-blue-700 bg-blue-50" : "border-slate-200"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-800">{s.nome}</p>
                      <p className="text-[11px] text-slate-500">{n(s.populacao)} hab.{s.pctDaCidade !== null ? ` · ${s.pctDaCidade.toLocaleString("pt-BR")}% da cidade` : ""}{s.quem ? ` · ${s.quem}` : ""}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${SUBST[s.status].cls}`}>{SUBST[s.status].txt}</span>
                      <button onClick={() => copiar(s)} className="text-xs font-semibold text-blue-700">{copiado === s.id ? "✅" : "Copiar"}</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            {subs.length > 200 && <p className="text-xs text-slate-500 pt-2">Mostrando 200 de {subs.length}. Use o filtro.</p>}
          </>
        )}
      </div>
    </div>
  );
}

/** Link público (somente leitura) das regiões para o agente de vendas da Alizo. */
function LinkAgente() {
  const [info, setInfo] = useState<{ ativo: boolean; url?: string; apiUrl?: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/app/territorio/link").then((r) => r.json()).then(setInfo).catch(() => setInfo({ ativo: false })); }, []);
  async function acao(a: "gerar" | "revogar") {
    if (a === "gerar" && info?.ativo && !window.confirm("Gerar um link novo desliga o link atual (quem o tem perde o acesso). Continuar?")) return;
    if (a === "revogar" && !window.confirm("Desligar o link? O agente deixa de conseguir consultar as regiões.")) return;
    setBusy(true); setMsg("");
    try {
      const r = await fetch("/api/app/territorio/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: a }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(d.error || "Erro."); return; }
      setInfo(d); setMsg(a === "gerar" ? "Link novo gerado." : "Link desligado.");
    } finally { setBusy(false); }
  }
  async function copiar(texto: string, rotulo: string) {
    try { await navigator.clipboard.writeText(texto); setMsg(`${rotulo} copiado!`); } catch { window.prompt("Copie o link:", texto); }
  }
  return (
    <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-sm font-black text-slate-800">🔗 Link para o agente de vendas (Alizo)</p>
      <p className="mt-0.5 text-xs text-slate-500">Página só de leitura: mostra o que está disponível, parcial ou indisponível, sem nomes de franqueados, contatos ou valores. Funciona sem login e sempre atualizada.</p>
      {info === null ? <p className="mt-2 text-xs text-slate-400">Carregando…</p> : info.ativo && info.url ? (
        <div className="mt-2 space-y-2">
          <input readOnly value={info.url} onFocus={(e) => e.target.select()} className="w-full rounded border border-slate-200 px-2 py-1 text-xs" />
          <div className="flex flex-wrap gap-2">
            <button onClick={() => copiar(info.url!, "Link da página")} className="rounded-lg bg-[#0f2a5e] px-3 py-1.5 text-xs font-bold text-white">📋 Copiar link da página</button>
            <button onClick={() => copiar(info.apiUrl!, "Link de dados (JSON)")} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700">🤖 Copiar link de dados (para o agente automático)</button>
            <button disabled={busy} onClick={() => acao("gerar")} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700">Gerar novo link</button>
            <button disabled={busy} onClick={() => acao("revogar")} className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700">Desligar</button>
          </div>
        </div>
      ) : (
        <button disabled={busy} onClick={() => acao("gerar")} className="mt-2 rounded-lg bg-[#f5c400] px-3 py-2 text-sm font-black text-[#0f2a5e] disabled:opacity-50">Gerar link de acesso</button>
      )}
      {msg && <p className="mt-2 text-xs font-semibold text-slate-600">{msg}</p>}
    </div>
  );
}

function Num({ l, v }: { l: string; v: string }) {
  return (
    <div className="rounded-lg bg-slate-50 p-2">
      <p className="text-[11px] text-slate-500">{l}</p>
      <p className="font-bold text-slate-800 tabular-nums">{v}</p>
    </div>
  );
}
