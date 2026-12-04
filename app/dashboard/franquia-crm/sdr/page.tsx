"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FRANQUIA_ETAPAS_ORDER, FRANQUIA_PIPELINE } from "@/lib/crm/franquia-pipeline";
import { buildWppUrl } from "@/lib/crm/followup-messages";
import { CAPITAL_LABEL, PERFIL_LABEL, PRAZO_LABEL } from "@/lib/franquia/sdr/score";

type Canal = "whatsapp" | "email" | "ligacao";
interface Item {
  leadId: string; nome: string; telefone: string | null; email: string | null; cidadeInformada: string | null;
  local: { codigoIbge: string; nome: string; uf: string; populacao: number | null; empresas: number | null; capacidade: number; vagas: number } | null;
  score: number | null; temperatura: "QUENTE" | "MORNO" | "FRIO" | null; etapa: string; origem: string | null; criadoEm: string;
  cadencia: { tipo: "NOVO" | "RESGATE"; passo: number; total: number; inicio: boolean };
  canal: Canal; descricao: string; mensagem: string; atrasoHoras: number; motivo: string;
}
interface Kpis {
  novosSemContato: number; naFilaHoje: number; estoqueAguardando: number; iniciosHoje: number; limiteDiario: number;
  quentes: number; emCadencia: number; semResposta: number; qualificados: number; reunioes: number; perdidosMes: number;
}

const TEMP = {
  QUENTE: { txt: "🔥 Quente", cls: "bg-red-100 text-red-700" },
  MORNO: { txt: "🌤️ Morno", cls: "bg-amber-100 text-amber-700" },
  FRIO: { txt: "🧊 Frio", cls: "bg-sky-100 text-sky-700" },
} as const;
const CANAL = { whatsapp: "💬 WhatsApp", email: "✉️ E-mail", ligacao: "📞 Ligação" } as const;

export default function SdrPage() {
  const [itens, setItens] = useState<Item[]>([]);
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [pipeline, setPipeline] = useState<{ etapa: string; total: number }[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [filtroCanal, setFiltroCanal] = useState<"" | Canal>("");
  const [qualificando, setQualificando] = useState<Item | null>(null);
  const [agendando, setAgendando] = useState<Item | null>(null);
  const [perdendo, setPerdendo] = useState<Item | null>(null);

  const carregar = useCallback(async () => {
    const r = await fetch("/api/app/franquia-sdr");
    if (!r.ok) { setErro("Não foi possível carregar a fila."); setCarregando(false); return; }
    const d = await r.json();
    setItens(d.itens); setKpis(d.kpis); setPipeline(d.pipeline); setErro(""); setCarregando(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function acao(leadId: string, corpo: Record<string, unknown>) {
    setAviso("");
    const r = await fetch(`/api/app/franquia-sdr/${leadId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setAviso(d.error || "Não foi possível concluir."); return null; }
    await carregar();
    return d;
  }

  async function normalizar() {
    setAviso("Identificando a cidade de cada lead e recalculando o score…");
    const r = await fetch("/api/app/franquia-sdr/normalizar", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    setAviso(r.ok ? `${d.comLocal} de ${d.total} leads com cidade identificada (${d.semLocal} sem). ${d.atualizados} atualizados.` : d.error || "Erro");
    carregar();
  }

  const lista = itens.filter((i) => !filtroCanal || i.canal === filtroCanal);
  const total = pipeline.reduce((a, p) => a + p.total, 0);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 mb-5">
        <div>
          <Link href="/dashboard/franquia-crm" className="text-xs text-blue-700 font-semibold">← CRM de Franquias</Link>
          <h1 className="text-2xl font-black text-slate-900">🎯 Funil SDR</h1>
          <p className="text-sm text-slate-500 mt-0.5">Quem contatar agora, por qual canal e com a mensagem pronta, já com os dados da região do lead.</p>
        </div>
        <button onClick={normalizar} className="text-sm font-semibold border border-slate-300 bg-white rounded-lg px-3 py-2 hover:bg-slate-50">🔄 Atualizar cidade e score dos leads</button>
      </div>
      {aviso && <p className="text-sm text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2 mb-4">{aviso}</p>}
      {erro && <p className="text-sm text-red-600 mb-4">{erro}</p>}

      {kpis && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
          <Kpi l="Novos sem nenhum contato" v={kpis.novosSemContato} c="text-red-600" />
          <Kpi l="Na fila hoje" v={kpis.naFilaHoje} c="text-blue-900" sub={kpis.estoqueAguardando > 0 ? `${kpis.estoqueAguardando} do estoque aguardam (limite ${kpis.limiteDiario}/dia)` : `${kpis.iniciosHoje} iniciados hoje`} />
          <Kpi l="Quentes" v={kpis.quentes} c="text-orange-600" />
          <Kpi l="Em cadência" v={kpis.emCadencia} c="text-indigo-600" />
          <Kpi l="Qualificados" v={kpis.qualificados} c="text-emerald-600" />
          <Kpi l="Reuniões agendadas" v={kpis.reunioes} c="text-violet-600" />
          <Kpi l="Sem resposta (nutrição)" v={kpis.semResposta} c="text-sky-600" />
          <Kpi l="Perdidos em 30 dias" v={kpis.perdidosMes} c="text-slate-500" />
        </div>
      )}

      {total > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Funil de leads ativos</p>
          <div className="flex gap-1.5 overflow-x-auto">
            {FRANQUIA_ETAPAS_ORDER.map((e) => {
              const n = pipeline.find((p) => p.etapa === e)?.total ?? 0;
              const cfg = FRANQUIA_PIPELINE[e];
              return (
                <div key={e} className="min-w-[108px] flex-1 rounded-lg p-2 text-center" style={{ background: cfg.bgColor }}>
                  <p className="text-lg font-black" style={{ color: cfg.color }}>{n}</p>
                  <p className="text-[11px] font-semibold text-slate-600 leading-tight">{cfg.emoji} {cfg.label}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 mb-3">
        <h2 className="text-lg font-black text-slate-900">Fila de hoje</h2>
        <div className="flex rounded-lg border border-slate-200 overflow-hidden ml-2">
          {([["", "Todos"], ["whatsapp", "WhatsApp"], ["email", "E-mail"], ["ligacao", "Ligação"]] as const).map(([v, l]) => (
            <button key={v} onClick={() => setFiltroCanal(v as "" | Canal)} className={`px-3 py-1.5 text-xs font-semibold ${filtroCanal === v ? "bg-blue-900 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{l}</button>
          ))}
        </div>
      </div>

      {carregando ? (
        <p className="text-sm text-slate-500">Carregando…</p>
      ) : lista.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
          Nada pendente agora. Quando chegar um lead novo ou um passo da cadência vencer, ele aparece aqui.
        </div>
      ) : (
        <div className="space-y-3">
          {lista.map((i) => (
            <Card key={i.leadId} item={i} acao={acao} onQualificar={() => setQualificando(i)} onReuniao={() => setAgendando(i)} onPerdido={() => setPerdendo(i)} />
          ))}
        </div>
      )}

      {qualificando && <ModalQualificar item={qualificando} onClose={() => setQualificando(null)} acao={acao} />}
      {agendando && <ModalReuniao item={agendando} onClose={() => setAgendando(null)} acao={acao} />}
      {perdendo && <ModalPerdido item={perdendo} onClose={() => setPerdendo(null)} acao={acao} />}
    </div>
  );
}

function Card({ item: i, acao, onQualificar, onReuniao, onPerdido }: {
  item: Item; acao: (id: string, c: Record<string, unknown>) => Promise<unknown>;
  onQualificar: () => void; onReuniao: () => void; onPerdido: () => void;
}) {
  const [texto, setTexto] = useState(i.mensagem);
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const wa = buildWppUrl(i.telefone, texto);
  const tel = i.telefone ? `tel:+${(i.telefone.replace(/\D/g, "").startsWith("55") ? "" : "55") + i.telefone.replace(/\D/g, "")}` : null;
  const t = i.temperatura ? TEMP[i.temperatura] : null;

  async function rodar(c: Record<string, unknown>) { setOcupado(true); await acao(i.leadId, c); setOcupado(false); }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <Link href={`/dashboard/franquia-crm/${i.leadId}`} className="font-black text-slate-900 hover:underline">{i.nome}</Link>
        {t && <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${t.cls}`}>{t.txt}{i.score !== null ? ` · ${i.score}` : ""}</span>}
        <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-700">
          {i.cadencia.tipo === "RESGATE" ? "Retomada" : "Lead novo"} · passo {i.cadencia.passo}/{i.cadencia.total}
        </span>
        <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700">{CANAL[i.canal]} · {i.descricao}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 mb-2">
        {i.local ? (
          <span>📍 {i.local.nome}/{i.local.uf} {i.local.vagas > 0
            ? <b className="text-green-700">· {i.local.vagas} vaga{i.local.vagas > 1 ? "s" : ""} de unidade</b>
            : <b className="text-red-600">· sem vaga de unidade</b>}</span>
        ) : (
          <span className="text-slate-400">📍 {i.cidadeInformada && !/^\d+$/.test(i.cidadeInformada) ? i.cidadeInformada : "cidade não identificada"}</span>
        )}
        {i.telefone && <span>📱 {i.telefone}</span>}
        {i.email && <span>✉️ {i.email}</span>}
      </div>
      <p className="text-xs text-slate-500 mb-2">{i.motivo}</p>

      {i.canal !== "email" ? (
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={i.canal === "ligacao" ? 7 : 5} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm mb-2 font-sans" />
      ) : (
        <p className="text-sm bg-slate-50 rounded-lg px-3 py-2 mb-2 text-slate-700">{i.mensagem}</p>
      )}

      <div className="flex flex-wrap gap-2">
        {i.canal === "whatsapp" && (
          <>
            <button disabled={!wa} onClick={() => { if (wa) { window.open(wa, "_blank", "noopener"); setAberto(true); } }} className="bg-green-600 text-white text-sm font-bold rounded-lg px-3 py-1.5 disabled:opacity-40">{wa ? "Abrir WhatsApp" : "Sem telefone"}</button>
            {aberto && <button disabled={ocupado} onClick={() => rodar({ acao: "contato", canal: "whatsapp" })} className="bg-blue-900 text-white text-sm font-bold rounded-lg px-3 py-1.5">✅ Enviei a mensagem</button>}
          </>
        )}
        {i.canal === "ligacao" && (
          <>
            {tel && <a href={tel} className="bg-green-600 text-white text-sm font-bold rounded-lg px-3 py-1.5">Ligar</a>}
            <button disabled={ocupado} onClick={() => rodar({ acao: "contato", canal: "ligacao" })} className="bg-blue-900 text-white text-sm font-bold rounded-lg px-3 py-1.5">✅ Liguei</button>
          </>
        )}
        {i.canal === "email" && (
          <button disabled={ocupado || !i.email} onClick={() => { if (confirm(`Enviar o e-mail agora para ${i.nome} (${i.email})?`)) rodar({ acao: "email" }); }} className="bg-blue-900 text-white text-sm font-bold rounded-lg px-3 py-1.5 disabled:opacity-40">{i.email ? "Enviar e-mail agora" : "Sem e-mail"}</button>
        )}
        <button disabled={ocupado} onClick={() => rodar({ acao: "respondeu" })} className="border border-slate-300 text-slate-700 text-sm font-semibold rounded-lg px-3 py-1.5 hover:bg-slate-50">💬 Respondeu</button>
        <button onClick={onQualificar} className="border border-slate-300 text-slate-700 text-sm font-semibold rounded-lg px-3 py-1.5 hover:bg-slate-50">📝 Qualificar</button>
        <button onClick={onReuniao} className="border border-slate-300 text-slate-700 text-sm font-semibold rounded-lg px-3 py-1.5 hover:bg-slate-50">📅 Reunião</button>
        <button onClick={onPerdido} className="text-red-600 text-sm font-semibold rounded-lg px-3 py-1.5 hover:bg-red-50">Sem interesse</button>
      </div>
    </div>
  );
}

function Modal({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-black text-slate-900">{titulo}</h3>
          <button onClick={onClose} className="text-2xl text-slate-400 leading-none">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Campo({ l, children }: { l: string; children: React.ReactNode }) {
  return (<label className="block mb-3"><span className="text-xs font-semibold text-slate-600">{l}</span><div className="mt-1">{children}</div></label>);
}
const sel = "w-full border border-slate-200 rounded-lg px-3 py-2 text-sm";

function ModalQualificar({ item, onClose, acao }: { item: Item; onClose: () => void; acao: (id: string, c: Record<string, unknown>) => Promise<unknown> }) {
  const [f, setF] = useState({ capital: "", prazo: "", perfil: "", dedicacao: "" });
  const [res, setRes] = useState<{ qualificado: boolean; motivo?: string; score: number; temperatura: string; motivos: string[] } | null>(null);
  async function salvar() {
    const d = (await acao(item.leadId, { acao: "qualificar", ...f })) as typeof res;
    if (d) setRes(d);
  }
  return (
    <Modal titulo={`Qualificar ${item.nome.split(" ")[0]}`} onClose={onClose}>
      {res ? (
        <div className="text-sm">
          <p className={`font-bold mb-1 ${res.qualificado ? "text-emerald-700" : "text-amber-700"}`}>{res.qualificado ? "✅ Qualificado: pronto para agendar a reunião." : `Ainda não qualificado: ${res.motivo ?? "já estava além desta etapa"}`}</p>
          <p className="text-slate-600 mb-2">Score {res.score} · {res.temperatura}</p>
          <ul className="text-xs text-slate-500 list-disc pl-5 mb-3">{res.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
          <button onClick={onClose} className="w-full bg-blue-900 text-white font-bold rounded-lg py-2">Fechar</button>
        </div>
      ) : (
        <>
          <Campo l="Capital disponível para investir"><select className={sel} value={f.capital} onChange={(e) => setF({ ...f, capital: e.target.value })}><option value="">Escolha…</option>{Object.entries(CAPITAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
          <Campo l="Quando quer começar"><select className={sel} value={f.prazo} onChange={(e) => setF({ ...f, prazo: e.target.value })}><option value="">Escolha…</option>{Object.entries(PRAZO_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
          <Campo l="Perfil"><select className={sel} value={f.perfil} onChange={(e) => setF({ ...f, perfil: e.target.value })}><option value="">Escolha…</option>{Object.entries(PERFIL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
          <Campo l="Dedicação"><select className={sel} value={f.dedicacao} onChange={(e) => setF({ ...f, dedicacao: e.target.value })}><option value="">Escolha…</option><option value="integral">Integral</option><option value="parcial">Parcial</option></select></Campo>
          <p className="text-[11px] text-slate-500 mb-3">Referência da COF: Home Office de R$ 27,3 mil a R$ 42,5 mil; Escritório de R$ 60 mil a R$ 93 mil de investimento total.</p>
          <button onClick={salvar} disabled={!f.capital && !f.prazo && !f.perfil && !f.dedicacao} className="w-full bg-blue-900 text-white font-bold rounded-lg py-2 disabled:opacity-40">Salvar qualificação</button>
        </>
      )}
    </Modal>
  );
}

function ModalReuniao({ item, onClose, acao }: { item: Item; onClose: () => void; acao: (id: string, c: Record<string, unknown>) => Promise<unknown> }) {
  const [quando, setQuando] = useState("");
  const [formato, setFormato] = useState("online");
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState("");
  async function salvar() {
    const d = (await acao(item.leadId, { acao: "reuniao", quando: new Date(quando).toISOString(), formato, link: link.trim() || null })) as { mensagem?: string } | null;
    if (d) setMsg(d.mensagem || "ok");
  }
  if (msg) {
    return (
      <Modal titulo="Reunião agendada" onClose={onClose}>
        <p className="text-xs text-slate-500 mb-2">Mensagem de confirmação pronta para o lead:</p>
        <p className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-3 mb-3 whitespace-pre-wrap">{msg}</p>
        <div className="flex gap-2">
          {item.telefone && <a href={buildWppUrl(item.telefone, msg) ?? undefined} target="_blank" rel="noreferrer" className="flex-1 text-center bg-emerald-600 text-white font-bold rounded-lg py-2 text-sm">Abrir no WhatsApp</a>}
          <button onClick={onClose} className="flex-1 border border-slate-300 rounded-lg py-2 text-sm font-semibold">Fechar</button>
        </div>
        <p className="text-[11px] text-slate-500 mt-2">Veja todas as reuniões em <Link href="/dashboard/franquia-crm/agenda" className="text-blue-700 font-semibold">Agenda</Link>.</p>
      </Modal>
    );
  }
  return (
    <Modal titulo={`Reunião com ${item.nome.split(" ")[0]}`} onClose={onClose}>
      <Campo l="Data e hora"><input type="datetime-local" className={sel} value={quando} onChange={(e) => setQuando(e.target.value)} /></Campo>
      <Campo l="Formato"><select className={sel} value={formato} onChange={(e) => setFormato(e.target.value)}><option value="online">Online</option><option value="presencial">Presencial</option></select></Campo>
      {formato === "online" && <Campo l="Link da reunião (opcional)"><input className={sel} placeholder="https://meet.google.com/…" value={link} onChange={(e) => setLink(e.target.value)} /></Campo>}
      <p className="text-[11px] text-slate-500 mb-3">O lead vai para “Reunião Agendada”, a cadência para e uma tarefa é criada no lead. Choques de horário são bloqueados.</p>
      <button onClick={salvar} disabled={!quando} className="w-full bg-blue-900 text-white font-bold rounded-lg py-2 disabled:opacity-40">Agendar</button>
    </Modal>
  );
}

function ModalPerdido({ item, onClose, acao }: { item: Item; onClose: () => void; acao: (id: string, c: Record<string, unknown>) => Promise<unknown> }) {
  const [motivo, setMotivo] = useState("");
  const opcoes = ["Sem interesse", "Sem capital", "Sem tempo", "Escolheu outra franquia", "Telefone/e-mail inválido", "Pediu para não ser contatado", "Região indisponível"];
  async function salvar() {
    const d = await acao(item.leadId, { acao: "perdido", motivo });
    if (d) onClose();
  }
  return (
    <Modal titulo={`Encerrar ${item.nome.split(" ")[0]}`} onClose={onClose}>
      <Campo l="Motivo"><select className={sel} value={opcoes.includes(motivo) ? motivo : ""} onChange={(e) => setMotivo(e.target.value)}><option value="">Escolha…</option>{opcoes.map((o) => <option key={o} value={o}>{o}</option>)}</select></Campo>
      <Campo l="Ou escreva"><input className={sel} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} /></Campo>
      <button onClick={salvar} disabled={!motivo.trim()} className="w-full bg-red-600 text-white font-bold rounded-lg py-2 disabled:opacity-40">Marcar como perdido</button>
    </Modal>
  );
}

function Kpi({ l, v, c, sub }: { l: string; v: number; c: string; sub?: string }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <p className={`text-2xl font-black ${c}`}>{v.toLocaleString("pt-BR")}</p>
      <p className="text-xs text-slate-500 mt-0.5">{l}</p>
      {sub && <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>}
    </div>
  );
}
