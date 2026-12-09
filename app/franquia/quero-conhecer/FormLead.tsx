"use client";
import { useState } from "react";
import { UFS } from "@/lib/franquia/lead-publico";

const campo = "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none focus:border-[#FAA419] focus:ring-2 focus:ring-[#FAA419]/30";

export default function FormLead() {
  const [f, setF] = useState({ nome: "", email: "", telefone: "", cidade: "", uf: "", site: "" });
  const [aceite, setAceite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [enviado, setEnviado] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErro("");
    try {
      const q = new URLSearchParams(window.location.search);
      const r = await fetch("/api/public/franquia/lead", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, consentimento: aceite, utm_source: q.get("utm_source") || "", utm_campaign: q.get("utm_campaign") || "" }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.error || "Não foi possível enviar. Tente novamente."); return; }
      setEnviado(true);
    } catch { setErro("Sem conexão. Tente novamente."); }
    finally { setBusy(false); }
  }

  if (enviado) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow-xl">
        <p className="text-5xl">✅</p>
        <h2 className="mt-3 text-2xl font-extrabold text-[#0A1A40]">Recebemos o seu interesse!</h2>
        <p className="mt-2 text-slate-600">Um consultor da Smarter vai falar com você pelo WhatsApp para apresentar o modelo da franquia na sua região.</p>
        <a href="/franquia" className="mt-5 inline-block rounded-xl bg-[#0A1A40] px-5 py-3 font-bold text-white">Conhecer o modelo enquanto isso</a>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="space-y-3 rounded-2xl bg-white p-6 shadow-xl">
      <h2 className="text-xl font-extrabold text-[#0A1A40]">Quero conhecer a franquia</h2>
      <p className="text-sm text-slate-500">Leva menos de 1 minuto.</p>
      <input className={campo} placeholder="Nome completo" autoComplete="name" value={f.nome} onChange={set("nome")} required />
      <input className={campo} type="email" placeholder="Seu melhor e-mail" autoComplete="email" value={f.email} onChange={set("email")} required />
      <input className={campo} type="tel" inputMode="tel" placeholder="WhatsApp com DDD" autoComplete="tel" value={f.telefone} onChange={set("telefone")} required />
      <div className="grid grid-cols-3 gap-2">
        <input className={`${campo} col-span-2`} placeholder="Cidade de interesse" value={f.cidade} onChange={set("cidade")} required />
        <select className={campo} value={f.uf} onChange={set("uf")} required aria-label="Estado">
          <option value="">UF</option>
          {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      {/* Armadilha para robôs: pessoas não veem nem preenchem. */}
      <input type="text" name="site" tabIndex={-1} autoComplete="off" value={f.site} onChange={set("site")} aria-hidden="true" style={{ position: "absolute", left: "-9999px", height: 0, width: 0, opacity: 0 }} />
      <label className="flex items-start gap-2 text-xs text-slate-600">
        <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5 h-4 w-4" required />
        <span>Concordo em receber contato da Smarter Estágios por WhatsApp, telefone e e-mail sobre a franquia.</span>
      </label>
      {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{erro}</p>}
      <button disabled={busy} className="w-full rounded-xl bg-[#FAA419] px-4 py-3.5 text-base font-black text-[#0A1A40] disabled:opacity-60">
        {busy ? "Enviando…" : "Quero receber o contato"}
      </button>
    </form>
  );
}
