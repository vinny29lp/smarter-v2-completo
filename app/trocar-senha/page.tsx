"use client";
import { useState } from "react";

export default function TrocarSenhaPage() {
  const [f, setF] = useState({ atual: "", nova: "", repetir: "" });
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = "w-full rounded-xl border-2 border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#0f2a5e]";

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    if (f.nova !== f.repetir) { setMsg({ ok: false, texto: "A confirmação não é igual à nova senha." }); return; }
    setBusy(true); setMsg(null);
    const r = await fetch("/api/app/conta/senha", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ atual: f.atual, nova: f.nova }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, texto: r.status === 401 ? "Entre no sistema para trocar a senha." : j.error || "Não foi possível trocar a senha." }); return; }
    setF({ atual: "", nova: "", repetir: "" });
    setMsg({ ok: true, texto: "Senha alterada." });
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f0f4f8] p-4">
      <form onSubmit={salvar} className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-6 shadow-sm">
        <h1 className="text-lg font-black text-[#0f2a5e]">Trocar minha senha</h1>
        <input className={input} type="password" autoComplete="current-password" placeholder="Senha atual" value={f.atual} onChange={e => setF({ ...f, atual: e.target.value })} required />
        <input className={input} type="password" autoComplete="new-password" placeholder="Nova senha (mínimo 8 caracteres)" minLength={8} value={f.nova} onChange={e => setF({ ...f, nova: e.target.value })} required />
        <input className={input} type="password" autoComplete="new-password" placeholder="Repita a nova senha" value={f.repetir} onChange={e => setF({ ...f, repetir: e.target.value })} required />
        {msg && <p className={`text-sm font-semibold ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.texto}</p>}
        <button disabled={busy} className="w-full rounded-xl bg-[#0f2a5e] py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Salvando..." : "Salvar nova senha"}</button>
        <a href="/dashboard" className="block text-center text-xs font-semibold text-slate-500 underline">Voltar ao sistema</a>
      </form>
    </main>
  );
}
