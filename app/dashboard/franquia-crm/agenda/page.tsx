"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { buildWppUrl } from "@/lib/crm/followup-messages";
import { agruparPorDia, mensagemReuniao, type TipoLembrete } from "@/lib/franquia/agenda";

interface Reuniao {
  id: string; leadId: string; inicio: string; duracaoMin: number; formato: string; link: string | null; status: string;
  observacao: string | null; confirmadaEm: string | null; nome: string; telefone: string | null; email: string | null;
  cidade: string | null; vagasNaCidade: number | null; temperatura: string | null; score: number | null;
  lembreteDevido: TipoLembrete | null; mensagemConfirmacao: string;
}
interface Candidato { id: string; nomeCompleto: string; cidade: string | null; temperatura: string | null; scoreSdr: number | null }
interface Dados {
  itens: Reuniao[]; candidatos: Candidato[]; horariosLivres: string[];
  kpis: { proximas: number; aguardandoConfirmacao: number; atrasadasSemResultado: number; realizadas: number; faltas: number; comparecimentoPct: number | null };
}

const STATUS: Record<string, { txt: string; cls: string }> = {
  agendada: { txt: "Agendada", cls: "bg-violet-100 text-violet-700" },
  realizada: { txt: "Realizada", cls: "bg-emerald-100 text-emerald-700" },
  nao_compareceu: { txt: "Não compareceu", cls: "bg-red-100 text-red-700" },
  cancelada: { txt: "Cancelada", cls: "bg-slate-100 text-slate-500" },
};
const fmtHora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const fmtDia = (dia: string) => new Date(dia + "T12:00:00-03:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
const fmtCurto = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const sel = "w-full border border-slate-200 rounded-lg px-3 py-2 text-sm";
/** datetime-local (horário de Brasília digitado) → ISO */
const paraISO = (local: string) => new Date(local + ":00-03:00").toISOString();
/** ISO → valor de datetime-local em Brasília */
const deISO = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3_600_000).toISOString().slice(0, 16);

export default function AgendaPage() {
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [modal, setModal] = useState<null | { tipo: "agendar"; leadId?: string; nome?: string; inicio?: string } | { tipo: "resultado"; r: Reuniao }>(null);
  const [mostrarEncerradas, setMostrarEncerradas] = useState(false);

  const carregar = useCallback(async () => {
    const r = await fetch("/api/app/franquia-agenda");
    if (!r.ok) { setErro("Não foi possível carregar a agenda."); return; }
    setD(await r.json()); setErro("");
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function acao(corpo: Record<string, unknown>) {
    setAviso("");
    const r = await fetch("/api/app/franquia-agenda", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setAviso(j.error || "Não foi possível concluir."); return null; }
    await carregar();
    return j;
  }

  const itens = (d?.itens ?? []).filter((i) => mostrarEncerradas || i.status === "agendada");
  const porId = new Map(itens.map((i) => [i.id, i]));
  const grupos = agruparPorDia(itens.map((i) => ({ id: i.id, inicio: new Date(i.inicio), status: i.status }))).map((g) => ({ dia: g.dia, itens: g.itens.map((x) => porId.get(x.id)!) }));
  const agora = Date.now();

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 mb-5">
        <div>
          <Link href="/dashboard/franquia-crm" className="text-xs text-blue-700 font-semibold">← CRM de Franquias</Link>
          <h1 className="text-2xl font-black text-slate-900">📅 Agenda de reuniões</h1>
          <p className="text-sm text-slate-500 mt-0.5">Reuniões de apresentação da franquia: confirmação, lembretes e resultado. Horário de Brasília.</p>
        </div>
        <button onClick={() => setModal({ tipo: "agendar" })} className="bg-blue-900 text-white font-bold rounded-lg px-4 py-2 text-sm">+ Nova reunião</button>
      </div>
      {aviso && <p className="text-sm text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2 mb-4">{aviso}</p>}
      {erro && <p className="text-sm text-red-600 mb-4">{erro}</p>}

      {d && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
          <Kpi l="Próximas" v={d.kpis.proximas} c="text-violet-600" />
          <Kpi l="Aguardando confirmação" v={d.kpis.aguardandoConfirmacao} c="text-amber-600" />
          <Kpi l="Sem resultado registrado" v={d.kpis.atrasadasSemResultado} c={d.kpis.atrasadasSemResultado ? "text-red-600" : "text-slate-400"} />
          <Kpi l="Realizadas" v={d.kpis.realizadas} c="text-emerald-600" />
          <Kpi l="Comparecimento" v={d.kpis.comparecimentoPct ?? 0} c="text-blue-900" suf={d.kpis.comparecimentoPct === null ? "—" : "%"} sub={`${d.kpis.faltas} falta(s)`} />
        </div>
      )}

      {d && d.horariosLivres.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Próximos horários livres (clique para agendar)</p>
          <div className="flex gap-2 flex-wrap">
            {d.horariosLivres.map((h) => (
              <button key={h} onClick={() => setModal({ tipo: "agendar", inicio: h })} className="text-xs font-semibold border border-slate-200 rounded-lg px-3 py-1.5 hover:bg-blue-50 hover:border-blue-300">{fmtCurto(h)}</button>
            ))}
          </div>
        </div>
      )}

      <label className="flex items-center gap-2 text-xs text-slate-600 mb-3">
        <input type="checkbox" checked={mostrarEncerradas} onChange={(e) => setMostrarEncerradas(e.target.checked)} /> Mostrar também realizadas, faltas e canceladas
      </label>

      {!d ? <p className="text-sm text-slate-500">Carregando…</p> : grupos.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm">Nenhuma reunião agendada. Qualifique um lead e marque a reunião.</div>
      ) : grupos.map((g) => (
        <section key={g.dia} className="mb-5">
          <h2 className="text-sm font-black text-slate-700 capitalize mb-2">{fmtDia(g.dia)}</h2>
          <div className="space-y-2">
            {g.itens.map((r) => {
              const passou = r.status === "agendada" && new Date(r.inicio).getTime() + r.duracaoMin * 60_000 < agora;
              const msg = r.lembreteDevido ? mensagemReuniao(r.lembreteDevido, { nome: r.nome, inicio: new Date(r.inicio), formato: r.formato, link: r.link }) : r.mensagemConfirmacao;
              const wpp = buildWppUrl(r.telefone, msg);
              return (
                <div key={r.id} className={`bg-white rounded-xl border p-4 ${passou ? "border-red-300" : "border-slate-200"}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-black text-slate-900">{fmtHora(r.inicio)}</span>
                    <span className="font-bold text-slate-800">{r.nome}</span>
                    <span className={`text-[11px] font-bold rounded-full px-2 py-0.5 ${(STATUS[r.status] ?? STATUS.agendada).cls}`}>{(STATUS[r.status] ?? STATUS.agendada).txt}</span>
                    {r.status === "agendada" && (r.confirmadaEm ? <span className="text-[11px] font-bold rounded-full px-2 py-0.5 bg-emerald-100 text-emerald-700">👍 Confirmou</span> : <span className="text-[11px] font-bold rounded-full px-2 py-0.5 bg-amber-100 text-amber-700">Sem confirmação</span>)}
                    {r.lembreteDevido && <span className="text-[11px] font-bold rounded-full px-2 py-0.5 bg-blue-100 text-blue-700">🔔 {r.lembreteDevido === "lembrete_2h" ? "Lembrete de 2h" : "Lembrete de 24h"} devido</span>}
                    {passou && <span className="text-[11px] font-bold rounded-full px-2 py-0.5 bg-red-100 text-red-700">Registre o resultado</span>}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {r.duracaoMin} min · {r.formato === "presencial" ? "Presencial" : "Online"}{r.link && <> · <a className="text-blue-700" href={r.link} target="_blank" rel="noreferrer">link</a></>}
                    {r.cidade && <> · {r.cidade}{r.vagasNaCidade !== null && ` (${r.vagasNaCidade} vaga${r.vagasNaCidade === 1 ? "" : "s"})`}</>}
                    {r.telefone && <> · {r.telefone}</>}
                  </p>
                  {r.observacao && <p className="text-xs text-slate-600 mt-1">📝 {r.observacao}</p>}
                  {r.status === "agendada" && (
                    <div className="flex flex-wrap gap-2 mt-3">
                      {wpp && <a href={wpp} target="_blank" rel="noreferrer" className="bg-emerald-600 text-white text-sm font-semibold rounded-lg px-3 py-1.5">{r.lembreteDevido ? "💬 Enviar lembrete" : "💬 Enviar confirmação"}</a>}
                      {r.lembreteDevido && <button onClick={() => acao({ acao: "lembrete", id: r.id, tipo: r.lembreteDevido })} className="border border-slate-300 text-sm font-semibold rounded-lg px-3 py-1.5 hover:bg-slate-50">Marcar lembrete enviado</button>}
                      {!r.confirmadaEm && <button onClick={() => acao({ acao: "confirmar", id: r.id })} className="border border-slate-300 text-sm font-semibold rounded-lg px-3 py-1.5 hover:bg-slate-50">👍 Lead confirmou</button>}
                      <button onClick={() => setModal({ tipo: "agendar", leadId: r.leadId, nome: r.nome, inicio: r.inicio })} className="border border-slate-300 text-sm font-semibold rounded-lg px-3 py-1.5 hover:bg-slate-50">Remarcar</button>
                      <button onClick={() => setModal({ tipo: "resultado", r })} className="bg-blue-900 text-white text-sm font-semibold rounded-lg px-3 py-1.5">Registrar resultado</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {modal?.tipo === "agendar" && d && <ModalAgendar candidatos={d.candidatos} pre={modal} acao={acao} onClose={() => setModal(null)} />}
      {modal?.tipo === "resultado" && <ModalResultado r={modal.r} acao={acao} onClose={() => setModal(null)} />}
    </div>
  );
}

function Modal({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3"><h3 className="text-lg font-black text-slate-900">{titulo}</h3><button onClick={onClose} className="text-2xl text-slate-400 leading-none">×</button></div>
        {children}
      </div>
    </div>
  );
}
function Campo({ l, children }: { l: string; children: React.ReactNode }) {
  return (<label className="block mb-3"><span className="text-xs font-semibold text-slate-600">{l}</span><div className="mt-1">{children}</div></label>);
}

function ModalAgendar({ candidatos, pre, acao, onClose }: { candidatos: Candidato[]; pre: { leadId?: string; nome?: string; inicio?: string }; acao: (c: Record<string, unknown>) => Promise<unknown>; onClose: () => void }) {
  const [leadId, setLeadId] = useState(pre.leadId ?? "");
  const [quando, setQuando] = useState(pre.inicio ? deISO(pre.inicio) : "");
  const [formato, setFormato] = useState("online");
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState<{ texto: string; telefone: string | null } | null>(null);
  async function salvar() {
    const j = (await acao({ acao: "agendar", leadId, quando: paraISO(quando), formato, link: link.trim() || null })) as { mensagem?: string } | null;
    if (j) setMsg({ texto: j.mensagem || "", telefone: null });
  }
  if (msg) {
    return (
      <Modal titulo="Reunião agendada" onClose={onClose}>
        <p className="text-xs text-slate-500 mb-2">Mensagem de confirmação (copie ou use o botão “Enviar confirmação” no cartão):</p>
        <p className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-3 mb-3 whitespace-pre-wrap">{msg.texto}</p>
        <button onClick={onClose} className="w-full border border-slate-300 rounded-lg py-2 text-sm font-semibold">Fechar</button>
      </Modal>
    );
  }
  return (
    <Modal titulo={pre.leadId ? `Remarcar ${pre.nome?.split(" ")[0] ?? ""}` : "Nova reunião"} onClose={onClose}>
      {!pre.leadId && (
        <Campo l="Lead qualificado">
          <select className={sel} value={leadId} onChange={(e) => setLeadId(e.target.value)}>
            <option value="">Escolha…</option>
            {candidatos.map((c) => <option key={c.id} value={c.id}>{c.nomeCompleto}{c.cidade ? ` · ${c.cidade}` : ""}{c.scoreSdr !== null ? ` · ${c.scoreSdr}` : ""}</option>)}
          </select>
          {candidatos.length === 0 && <span className="text-[11px] text-slate-500">Nenhum lead qualificado agora. Qualifique no Funil SDR ou agende pelo cartão do lead.</span>}
        </Campo>
      )}
      <Campo l="Data e hora (Brasília)"><input type="datetime-local" className={sel} value={quando} onChange={(e) => setQuando(e.target.value)} /></Campo>
      <Campo l="Formato"><select className={sel} value={formato} onChange={(e) => setFormato(e.target.value)}><option value="online">Online</option><option value="presencial">Presencial</option></select></Campo>
      {formato === "online" && <Campo l="Link (opcional)"><input className={sel} placeholder="https://meet.google.com/…" value={link} onChange={(e) => setLink(e.target.value)} /></Campo>}
      <button onClick={salvar} disabled={!leadId || !quando} className="w-full bg-blue-900 text-white font-bold rounded-lg py-2 disabled:opacity-40">{pre.leadId ? "Remarcar" : "Agendar"}</button>
    </Modal>
  );
}

function ModalResultado({ r, acao, onClose }: { r: Reuniao; acao: (c: Record<string, unknown>) => Promise<unknown>; onClose: () => void }) {
  const [obs, setObs] = useState("");
  const [msg, setMsg] = useState("");
  async function enviar(resultado: string) {
    const j = (await acao({ acao: "resultado", id: r.id, resultado, observacao: obs })) as { mensagem?: string | null } | null;
    if (!j) return;
    if (j.mensagem) setMsg(j.mensagem); else onClose();
  }
  if (msg) {
    const wpp = buildWppUrl(r.telefone, msg);
    return (
      <Modal titulo="Falta registrada" onClose={onClose}>
        <p className="text-xs text-slate-500 mb-2">Uma tarefa de reagendar em 24h foi criada. Mensagem sugerida:</p>
        <p className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-3 mb-3 whitespace-pre-wrap">{msg}</p>
        <div className="flex gap-2">
          {wpp && <a href={wpp} target="_blank" rel="noreferrer" className="flex-1 text-center bg-emerald-600 text-white font-bold rounded-lg py-2 text-sm">Abrir no WhatsApp</a>}
          <button onClick={onClose} className="flex-1 border border-slate-300 rounded-lg py-2 text-sm font-semibold">Fechar</button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal titulo={`Resultado: ${r.nome.split(" ")[0]}`} onClose={onClose}>
      <Campo l="Observação (opcional)"><input className={sel} maxLength={300} value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
      <div className="grid gap-2">
        <button onClick={() => enviar("realizada")} className="bg-emerald-600 text-white font-bold rounded-lg py-2 text-sm">✅ Reunião realizada (vai para Apresentação)</button>
        <button onClick={() => enviar("nao_compareceu")} className="bg-amber-500 text-white font-bold rounded-lg py-2 text-sm">⚠️ Não compareceu</button>
        <button onClick={() => enviar("cancelada")} className="border border-slate-300 font-semibold rounded-lg py-2 text-sm">Cancelada (volta para Qualificado)</button>
      </div>
    </Modal>
  );
}

function Kpi({ l, v, c, sub, suf }: { l: string; v: number; c: string; sub?: string; suf?: string }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <p className={`text-2xl font-black ${c}`}>{suf === "—" ? "—" : `${v.toLocaleString("pt-BR")}${suf ?? ""}`}</p>
      <p className="text-xs text-slate-500 mt-0.5">{l}</p>
      {sub && <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>}
    </div>
  );
}
