"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { SCRIPT_VISITA, SCRIPT_LIGACAO, OBJECOES, MENSAGENS_PRONTAS, preencher } from "@/lib/prospeccao/kit";

interface Props { unidade: { nome: string; cidade: string } | null; nomeUsuario: string; linkParceria: string; linkCadastro: string }

function Copiar({ texto, rotulo = "Copiar" }: { texto: string; rotulo?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
      onClick={() => { navigator.clipboard.writeText(texto).then(() => { setOk(true); setTimeout(() => setOk(false), 1800); }).catch(() => {}); }}>
      {ok ? "Copiado ✓" : rotulo}
    </button>
  );
}

function CartaoLink({ titulo, descricao, link }: { titulo: string; descricao: string; link: string }) {
  const [qr, setQr] = useState("");
  useEffect(() => { QRCode.toDataURL(link, { width: 480, margin: 1, errorCorrectionLevel: "M" }).then(setQr).catch(() => setQr("")); }, [link]);
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm flex flex-col sm:flex-row gap-4">
      <div className="shrink-0 w-36 h-36 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden">
        {qr ? <img src={qr} alt={`QR code: ${titulo}`} className="w-full h-full" /> : <span className="text-xs text-slate-400">Gerando…</span>}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <h3 className="font-bold text-slate-800">{titulo}</h3>
        <p className="text-sm text-slate-500">{descricao}</p>
        <p className="text-xs break-all rounded bg-slate-50 p-2 text-slate-600">{link}</p>
        <div className="flex flex-wrap gap-2">
          <Copiar texto={link} rotulo="Copiar link" />
          <a className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" target="_blank" rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(link)}`}>Enviar no WhatsApp</a>
          {qr && <a className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" href={qr} download={`qr-${titulo.toLowerCase().replace(/\W+/g, "-")}.png`}>Baixar QR (PNG)</a>}
        </div>
      </div>
    </div>
  );
}

function Bloco({ titulo, itens }: { titulo: string; itens: { titulo: string; texto: string }[] }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm space-y-3">
      <h3 className="font-bold text-slate-800">{titulo}</h3>
      {itens.map((i) => (
        <div key={i.titulo} className="rounded-lg bg-slate-50 p-3">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-bold text-slate-500">{i.titulo}</p>
            <Copiar texto={i.texto} />
          </div>
          <p className="mt-1 text-sm text-slate-700 whitespace-pre-line">{i.texto}</p>
        </div>
      ))}
    </div>
  );
}

export function KitClient({ unidade, nomeUsuario, linkParceria, linkCadastro }: Props) {
  const dados = { nome: nomeUsuario.split(" ")[0] || undefined, cidade: unidade?.cidade, linkParceria, linkCadastro };
  const p = (l: { titulo: string; texto: string }[]) => l.map((i) => ({ ...i, texto: preencher(i.texto, dados) }));
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-800">Kit de prospecção de empresas</h2>
        <p className="mt-1 text-sm text-slate-500">
          Links, QR codes, folder para imprimir, scripts de visita e ligação e respostas para objeções{unidade ? ` — unidade ${unidade.nome}` : ""}. Tudo o que a empresa preencher entra no CRM da sua unidade.
        </p>
      </div>

      <div className="space-y-3">
        <CartaoLink titulo="Apresentação para a empresa" descricao="Página que explica o serviço. A empresa deixa o contato e vira lead no seu CRM. Use no primeiro contato." link={linkParceria} />
        <CartaoLink titulo="Cadastro da empresa" descricao="A empresa já se cadastra com CNPJ e dados. Use quando ela já demonstrou interesse. Você recebe aviso e aprova no sistema." link={linkCadastro} />
      </div>

      <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-800">Folder para imprimir</h3>
          <p className="text-sm text-slate-500">Uma página A4 com os dois QR codes e o contato da unidade. Na janela de impressão escolha “Salvar como PDF” ou imprima direto.</p>
        </div>
        <a href="/dashboard/kit-prospeccao/folder" target="_blank" rel="noreferrer" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Abrir folder</a>
      </div>

      <Bloco titulo="Script de visita" itens={p(SCRIPT_VISITA)} />
      <Bloco titulo="Script de ligação" itens={p(SCRIPT_LIGACAO)} />
      <Bloco titulo="Mensagens prontas de WhatsApp" itens={p(MENSAGENS_PRONTAS)} />
      <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm space-y-3">
        <h3 className="font-bold text-slate-800">Objeções e respostas</h3>
        {OBJECOES.map((o) => (
          <div key={o.objecao} className="rounded-lg bg-slate-50 p-3">
            <div className="flex items-start justify-between gap-3"><p className="text-sm font-semibold text-slate-800">“{o.objecao}”</p><Copiar texto={o.resposta} /></div>
            <p className="mt-1 text-sm text-slate-700">{o.resposta}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-400">Os trechos entre {"{chaves}"} (como {"{contato}"} e {"{empresa}"}) devem ser trocados por você antes de enviar.</p>
    </div>
  );
}
