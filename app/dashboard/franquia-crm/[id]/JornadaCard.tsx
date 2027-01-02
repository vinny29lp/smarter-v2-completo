"use client";
import { useState } from "react";

export interface JornadaLead {
  id: string; tokenPublico: string | null; visualizacoes: number; apresentacaoAbertaEm: string | null; cofBaixadaEm: string | null;
  cadastroEm: string | null; contratoDocId: string | null; contratoEnviadoEm: string | null; contratoAssinadoEm: string | null;
  franchiseId: string | null; manualEnviadoEm: string | null;
  pix?: { em: string; idPix: string; valor: number | null } | null;
  linkExpiraEm?: string | null; cadastro?: any; contratoRegiao?: string | null; contratoFormaPagamento?: string | null; valorInvestimento?: number | null;
}

const fmt = (d: string | null) => d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null;

export function JornadaCard({ lead, onChange }: { lead: JornadaLead; onChange: () => void }) {
  const [link, setLink] = useState<string | null>(null);
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);

  const c = lead.cadastro || {};
  const [f, setF] = useState<Record<string, string>>({
    nome: c.nome || "", cpf: c.cpf || "", email: c.email || "", telefone: c.telefone || "", nomeUnidade: c.nomeUnidade || "",
    cidade: c.cidade || "", uf: c.uf || "", regioes: c.regioes || "", enderecoCompleto: c.enderecoCompleto || "",
    regiao: lead.contratoRegiao || "", valor: lead.valorInvestimento != null ? String(lead.valorInvestimento) : "", formaPagamento: lead.contratoFormaPagamento || "",
  });
  const [isencao, setIsencao] = useState(c.isencaoSistema === true);
  const setCampo = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function salvarDados() {
    setBusy(true); setMsg("");
    try {
      const { regiao, valor, formaPagamento, enderecoCompleto, ...cad } = f;
      const r = await fetch(`/api/app/franquia-crm/${lead.id}/jornada`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "dados", cadastro: { ...c, ...cad }, regiao, valor, formaPagamento, enderecoCompleto, isencaoSistema: isencao }) });
      const d = await r.json().catch(() => ({}));
      setMsg(r.ok ? "Dados do contrato salvos." : (d.error || "Erro ao salvar."));
      if (r.ok) onChange();
    } finally { setBusy(false); }
  }

  async function chamar(acao: "link" | "contrato", extra: Record<string, unknown> = {}) {
    setBusy(true); setMsg("");
    try {
      const r = await fetch(`/api/app/franquia-crm/${lead.id}/jornada`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao, ...extra }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(d.error || "Erro"); return; }
      if (acao === "link") { setLink(d.url); try { await navigator.clipboard.writeText(d.url); setMsg(`Link copiado! Vale até ${new Date(d.expiraEm).toLocaleDateString("pt-BR")}.`); } catch { setMsg("Link gerado."); } }
      else { setMsg("Contrato enviado ao Autentique."); }
      onChange();
    } finally { setBusy(false); }
  }

  async function copiarCadastro() {
    setBusy(true); setMsg("");
    try {
      const r = await fetch(`/api/app/franquia-crm/${lead.id}/jornada`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "link" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(d.error || "Erro ao gerar o link."); return; }
      setLink(d.cadastroUrl);
      try { await navigator.clipboard.writeText(d.cadastroUrl); setMsg(`Link do cadastro de fechamento copiado! Vale até ${new Date(d.expiraEm).toLocaleDateString("pt-BR")}. Mande ao candidato.`); } catch { setMsg("Link gerado. Copie o campo abaixo."); }
      onChange();
    } finally { setBusy(false); }
  }

  const [idPix, setIdPix] = useState(""); const [valorPix, setValorPix] = useState(""); const [conferi, setConferi] = useState(false);
  async function pixAcao(acao: "conciliarPix" | "desfazerPix") {
    setBusy(true); setMsg("");
    try {
      const r = await fetch(`/api/app/franquia-crm/${lead.id}/jornada`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao, idPix, valor: valorPix, conferiNoExtrato: conferi }) });
      const d = await r.json().catch(() => ({}));
      setMsg(r.ok ? (acao === "conciliarPix" ? "Pix conciliado." : "Conciliação desfeita.") : (d.error || "Erro"));
      if (r.ok) { setIdPix(""); setValorPix(""); setConferi(false); onChange(); }
    } finally { setBusy(false); }
  }

  const [assin, setAssin] = useState<{ shortLink: string; visualizou: boolean; visualizouEm: string | null } | null>(null);
  async function linkAssinatura(abrirWhats: boolean) {
    setBusy(true); setMsg("");
    try {
      const r = await fetch(`/api/app/franquia-crm/${lead.id}/jornada`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "linkAssinatura" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(d.error || "Erro ao gerar o link."); return; }
      setAssin({ shortLink: d.shortLink, visualizou: !!d.visualizou, visualizouEm: d.visualizouEm });
      const texto = `Olá${c.nome ? `, ${String(c.nome).split(" ")[0]}` : ""}! Segue o link para assinar o seu contrato de franquia Smarter Estágios: ${d.shortLink}`;
      if (abrirWhats) {
        let fone = String(c.telefone || "").replace(/\D/g, "");
        if (fone && !fone.startsWith("55") && fone.length <= 11) fone = "55" + fone;
        window.open(fone ? `https://wa.me/${fone}?text=${encodeURIComponent(texto)}` : `https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
        setMsg("WhatsApp aberto com a mensagem pronta.");
      } else {
        try { await navigator.clipboard.writeText(d.shortLink); setMsg("Link de assinatura copiado! Cole no WhatsApp."); } catch { setMsg("Link gerado. Copie o campo abaixo."); }
      }
    } finally { setBusy(false); }
  }

  const passos: [string, string | null][] = [
    ["Apresentação aberta", lead.apresentacaoAbertaEm ? `${fmt(lead.apresentacaoAbertaEm)} (${lead.visualizacoes}x)` : null],
    ["COF baixada", fmt(lead.cofBaixadaEm)],
    ["Cadastro recebido", fmt(lead.cadastroEm)],
    ["Contrato enviado", fmt(lead.contratoEnviadoEm)],
    ["Contrato assinado", fmt(lead.contratoAssinadoEm)],
    ["Acesso criado", lead.franchiseId ? "sim" : lead.contratoAssinadoEm ? `a partir de ${fmt(new Date(new Date(lead.contratoAssinadoEm).getTime() + 86_400_000).toISOString())}` : null],
    ["Convite enviado (manual)", fmt(lead.manualEnviadoEm)],
    ["E-mail recebido", null],
    ["Pix conciliado", fmt(lead.pix?.em ?? null)],
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4">
      <p className="text-xs font-bold text-slate-500 uppercase mb-3">Jornada de fechamento</p>
      <ul className="space-y-1 text-sm">
        {passos.map(([t, v]) => <li key={t} className="flex justify-between"><span className={v ? "text-slate-800" : "text-slate-400"}>{v ? "✅" : "⬜"} {t}</span><span className="text-xs text-slate-500">{v || "—"}</span></li>)}
      </ul>
      <div className="mt-3 space-y-2">
        <button disabled={busy} onClick={() => chamar("link")} className="w-full rounded-lg bg-[#0f2a5e] px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
          🔗 {lead.tokenPublico ? "Copiar link Apresentação + COF" : "Gerar link Apresentação + COF"}
        </button>
        {lead.tokenPublico && lead.linkExpiraEm && (
          <p className="text-[11px] text-slate-500">Link válido até <b>{new Date(lead.linkExpiraEm).toLocaleDateString("pt-BR")}</b> (30 dias após o envio){new Date(lead.linkExpiraEm) < new Date() ? " — EXPIRADO" : ""}.{" "}
            <button disabled={busy} onClick={() => chamar("link", { renovar: true })} className="font-bold text-blue-700 underline">Renovar +30 dias</button></p>
        )}
        {!lead.contratoDocId && (
          <button disabled={busy} onClick={copiarCadastro} className="w-full rounded-lg border-2 border-[#0f2a5e] px-3 py-2 text-sm font-bold text-[#0f2a5e] disabled:opacity-50">
            📝 Copiar link do cadastro de fechamento (dados p/ contrato)
          </button>
        )}
        {link && <input readOnly value={link} onFocus={e => e.target.select()} className="w-full rounded border border-slate-200 px-2 py-1 text-xs" />}
        {lead.cadastroEm && !lead.contratoDocId && (
          <details className="rounded-lg border border-slate-200 p-2 text-xs">
            <summary className="cursor-pointer font-bold text-slate-700">📝 Dados do contrato (editáveis)</summary>
            <div className="mt-2 space-y-1.5">
              {([["nome", "Nome completo"], ["cpf", "CPF (só números)"], ["email", "E-mail"], ["telefone", "Telefone"], ["nomeUnidade", "Nome da unidade"], ["cidade", "Cidade"], ["uf", "UF"]] as const).map(([k, r]) => (
                <label key={k} className="block"><span className="text-slate-500">{r}</span><input value={f[k]} onChange={setCampo(k)} className="w-full rounded border border-slate-300 px-2 py-1" /></label>))}
              <label className="block"><span className="text-slate-500">Endereço completo (rua, nº, bairro, cidade, CEP)</span><input value={f.enderecoCompleto} onChange={setCampo("enderecoCompleto")} className="w-full rounded border border-slate-300 px-2 py-1" /></label>
              <label className="block"><span className="text-slate-500">Região da franquia (cláusula 3.1.3) — ex.: Santa Isabel - SP</span><input value={f.regiao} onChange={setCampo("regiao")} className="w-full rounded border border-slate-300 px-2 py-1" /></label>
              <label className="block"><span className="text-slate-500">Região de atuação (Victor prospecta)</span><textarea rows={2} value={f.regioes} onChange={setCampo("regioes")} className="w-full rounded border border-slate-300 px-2 py-1" /></label>
              <label className="block"><span className="text-slate-500">Valor negociado da região (R$) *</span><input type="number" step="0.01" value={f.valor} onChange={setCampo("valor")} className="w-full rounded border border-slate-300 px-2 py-1" /></label>
              <label className="block"><span className="text-slate-500">Forma de pagamento *</span><textarea rows={2} value={f.formaPagamento} onChange={setCampo("formaPagamento")} placeholder="Ex.: entrada de R$ 1.500,00 e 3 parcelas de R$ 1.000,00 no PIX" className="w-full rounded border border-slate-300 px-2 py-1" /></label>
              <label className="flex items-start gap-2"><input type="checkbox" checked={isencao} onChange={(e) => setIsencao(e.target.checked)} /><span className="text-slate-600">A proposta aceita isenta a 1ª mensalidade do sistema (o seguro por estagiário continua sendo cobrado)</span></label>
              <button disabled={busy} onClick={salvarDados} className="w-full rounded bg-slate-800 px-3 py-1.5 font-bold text-white disabled:opacity-50">Salvar dados do contrato</button>
            </div>
          </details>
        )}
        {lead.cadastroEm && !lead.contratoDocId && (
          <a href={`/api/app/franquia-crm/${lead.id}/contrato-pdf`} className="block text-center text-xs font-bold text-blue-700 underline">📄 Baixar PDF do contrato para conferir</a>
        )}
        {lead.cadastroEm && !lead.contratoDocId && (
          <button disabled={busy} onClick={() => chamar("contrato")} className="w-full rounded-lg bg-[#f5c400] px-3 py-2 text-sm font-black text-[#0f2a5e] disabled:opacity-50">✍️ Enviar contrato para assinatura</button>
        )}
        {lead.contratoDocId && !lead.contratoAssinadoEm && (
          <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2">
            <p className="text-[11px] text-amber-900">O e-mail do Autentique pode cair no spam. Envie o link de assinatura direto ao candidato:</p>
            <div className="flex gap-1.5">
              <button disabled={busy} onClick={() => linkAssinatura(false)} className="flex-1 rounded-lg bg-[#0f2a5e] px-2 py-2 text-xs font-bold text-white disabled:opacity-50">🔗 Copiar link de assinatura</button>
              <button disabled={busy} onClick={() => linkAssinatura(true)} className="flex-1 rounded-lg bg-green-600 px-2 py-2 text-xs font-bold text-white disabled:opacity-50">💬 Enviar por WhatsApp</button>
            </div>
            {assin && (
              <>
                <input readOnly value={assin.shortLink} onFocus={e => e.target.select()} className="w-full rounded border border-slate-200 px-2 py-1 text-xs" />
                <p className="text-[11px] text-slate-600">{assin.visualizou ? `👀 O candidato já abriu o contrato${assin.visualizouEm ? ` em ${fmt(assin.visualizouEm)}` : ""}.` : "O candidato ainda não abriu o contrato."}</p>
              </>
            )}
          </div>
        )}
        {lead.contratoDocId && (lead.pix ? (
          <div className="rounded-lg border border-green-200 bg-green-50 p-2 text-xs text-green-900">
            <p><b>Pix conciliado</b>{lead.pix.valor != null ? ` · R$ ${lead.pix.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : ""} · {lead.pix.idPix}</p>
            <button disabled={busy} onClick={() => { if (window.confirm("Desfazer a conciliação deste Pix?")) pixAcao("desfazerPix"); }} className="mt-1 font-bold text-red-700 underline">Desfazer</button>
          </div>
        ) : (
          <details className="rounded-lg border border-slate-200 p-2 text-xs">
            <summary className="cursor-pointer font-bold text-slate-700">💰 Conciliar o Pix deste contrato</summary>
            <div className="mt-2 space-y-1.5">
              <p className="text-slate-500">Só confirme o que você viu no extrato bancário. Comprovante enviado pelo candidato não vale.</p>
              <input value={idPix} onChange={(e) => setIdPix(e.target.value)} placeholder="Identificador do Pix no extrato" className="w-full rounded border border-slate-300 px-2 py-1" />
              <input type="number" step="0.01" value={valorPix} onChange={(e) => setValorPix(e.target.value)} placeholder="Valor recebido (R$)" className="w-full rounded border border-slate-300 px-2 py-1" />
              <label className="flex gap-1.5"><input type="checkbox" checked={conferi} onChange={(e) => setConferi(e.target.checked)} />Conferi no extrato e é deste contrato.</label>
              <button disabled={busy || !conferi} onClick={() => pixAcao("conciliarPix")} className="w-full rounded bg-slate-800 px-3 py-1.5 font-bold text-white disabled:opacity-50">Confirmar conciliação</button>
            </div>
          </details>
        ))}
        {lead.contratoDocId && lead.tokenPublico && <a href={`/api/public/franquia/contrato/${lead.tokenPublico}`} className="block text-center text-xs font-bold text-blue-700 underline">📄 Baixar contrato em PDF{lead.contratoAssinadoEm ? " (assinado)" : ""}</a>}
        {lead.franchiseId && <a href="/dashboard/franqueados" className="block text-center text-xs font-bold text-blue-700 underline">Ver unidade criada</a>}
        {msg && <p className="text-xs font-semibold text-slate-600">{msg}</p>}
      </div>
    </div>
  );
}
