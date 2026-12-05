/** Folder A4 frente e verso para entregar a empresas. Só usa argumentos que já estão na landing /parceria. */
export interface FolderProps {
  unidade: { nome: string; cidade: string; uf: string; contato: string[] } | null;
  qrCadastro: string;
  qrApresentacao: string;
}

const NAVY = "#0D2B5C";
const GOLD = "#F4B400";

const CSS = `
.fd{font-family:"Segoe UI",Helvetica,Arial,sans-serif;color:#0f172a;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.fd *{box-sizing:border-box}
.fd .pg{position:relative;width:210mm;height:297mm;margin:0 auto 10mm;background:#fff;overflow:hidden;box-shadow:0 4px 30px rgba(15,23,42,.18);page-break-after:always;break-after:page}
.fd .pg:last-child{page-break-after:auto;break-after:auto}
@page{size:A4;margin:0}
@media print{.fd .pg{margin:0;box-shadow:none}body{background:#fff!important}.no-print{display:none!important}}

/* ---------- FRENTE ---------- */
.fd .hero{position:relative;height:156mm;background:${NAVY};color:#fff;padding:14mm 16mm 0;overflow:hidden}
.fd .hero:before{content:"";position:absolute;right:-38mm;top:-30mm;width:120mm;height:120mm;border-radius:50%;background:radial-gradient(circle at 30% 30%,#1b4a98,#0D2B5C 70%);opacity:.9}
.fd .hero:after{content:"";position:absolute;right:-18mm;top:50mm;width:58mm;height:58mm;border-radius:50%;border:4.5mm solid ${GOLD};opacity:.95}
.fd .top{position:relative;z-index:2;display:flex;justify-content:space-between;align-items:center}
.fd .marca{display:flex;align-items:center;gap:3mm}
.fd .marca img{height:11mm}
.fd .marca b{font-size:14pt;font-weight:900;letter-spacing:-.01em}
.fd .marca b i{font-style:normal;color:${GOLD}}
.fd .pill{font-size:9pt;font-weight:600;letter-spacing:.04em;border:1px solid rgba(255,255,255,.35);border-radius:99px;padding:2mm 4mm;color:#e2e8f0}
.fd .eyebrow{position:relative;z-index:2;margin-top:15mm;font-size:9.5pt;font-weight:800;letter-spacing:.22em;color:${GOLD}}
.fd h1{position:relative;z-index:2;margin:4mm 0 0;font-size:41pt;line-height:1.02;font-weight:900;letter-spacing:-.02em;max-width:150mm}
.fd h1 span{color:${GOLD}}
.fd .sub{position:relative;z-index:2;margin-top:6mm;max-width:118mm;font-size:12.5pt;line-height:1.5;color:#dbe4f3}
.fd .stats{position:absolute;z-index:2;left:16mm;right:16mm;bottom:9mm;display:flex;gap:6mm}
.fd .stat{flex:1;border-top:2px solid ${GOLD};padding-top:3mm}
.fd .stat b{display:block;font-size:17pt;font-weight:900;line-height:1.1}
.fd .stat small{display:block;margin-top:1mm;font-size:8.5pt;color:#b9c7e0;line-height:1.3}

.fd .meio{padding:11mm 16mm 0}
.fd .meio h2{margin:0 0 6mm;font-size:16pt;font-weight:900;color:${NAVY};letter-spacing:-.01em}
.fd .meio h2 span{display:inline-block;width:10mm;height:1.6mm;background:${GOLD};vertical-align:middle;margin-left:3mm;border-radius:2px}
.fd .grade{display:grid;grid-template-columns:1fr 1fr;gap:5mm}
.fd .card{display:flex;gap:4mm;align-items:flex-start;padding:4.5mm;border:1px solid #e2e8f0;border-radius:4mm;background:#f8fafc}
.fd .ico{flex:none;width:11mm;height:11mm;border-radius:3mm;background:${NAVY};display:flex;align-items:center;justify-content:center}
.fd .ico svg{width:6.2mm;height:6.2mm;stroke:${GOLD};fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.fd .card b{display:block;font-size:10.5pt;color:${NAVY};line-height:1.2}
.fd .card p{margin:1.2mm 0 0;font-size:8.8pt;line-height:1.4;color:#475569}

.fd .cta{position:absolute;left:0;right:0;bottom:0;height:49mm;background:${GOLD};display:flex;align-items:center;justify-content:space-between;padding:0 16mm}
.fd .cta h3{margin:0;font-size:19pt;line-height:1.1;font-weight:900;color:${NAVY};letter-spacing:-.01em}
.fd .cta p{margin:2mm 0 0;font-size:10pt;color:#3b3200;font-weight:600}
.fd .cta .passos{margin-top:3mm;display:flex;gap:2mm;align-items:center;font-size:8.5pt;font-weight:800;color:${NAVY}}
.fd .cta .passos i{font-style:normal;background:${NAVY};color:#fff;border-radius:99px;padding:1mm 3mm}
.fd .qrbox{flex:none;background:#fff;border-radius:4mm;padding:3mm;box-shadow:0 2px 0 rgba(0,0,0,.12);text-align:center}
.fd .qrbox img{display:block;width:34mm;height:34mm}
.fd .qrbox small{display:block;margin-top:1mm;font-size:7pt;font-weight:800;letter-spacing:.12em;color:${NAVY}}

/* ---------- VERSO ---------- */
.fd .vtopo{height:38mm;background:${NAVY};color:#fff;padding:11mm 16mm 0;position:relative;overflow:hidden}
.fd .vtopo:after{content:"";position:absolute;right:-14mm;top:-14mm;width:52mm;height:52mm;border-radius:50%;border:4mm solid ${GOLD}}
.fd .vtopo .marca img{height:9mm}
.fd .vtopo .marca b{font-size:12pt}
.fd .vtopo h2{margin:5mm 0 0;font-size:22pt;font-weight:900;letter-spacing:-.01em}
.fd .vtopo h2 span{color:${GOLD}}
.fd .corpo{padding:12mm 16mm 0}
.fd .passos-l{position:relative}
.fd .passos-l:before{content:"";position:absolute;left:5.2mm;top:6mm;bottom:6mm;width:.9mm;background:#d6deec}
.fd .p{position:relative;display:flex;gap:6mm;align-items:flex-start;margin-bottom:8.5mm}
.fd .p .n{position:relative;z-index:1;flex:none;width:11.5mm;height:11.5mm;border-radius:50%;background:${GOLD};color:${NAVY};font-weight:900;font-size:13pt;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 1.6mm #fff}
.fd .p b{display:block;font-size:11.5pt;color:${NAVY}}
.fd .p span{display:block;margin-top:1mm;font-size:9.5pt;line-height:1.45;color:#475569;max-width:140mm}

.fd .comp{margin-top:2mm;border:1px solid #e2e8f0;border-radius:4mm;overflow:hidden}
.fd .comp .l{display:grid;grid-template-columns:1.25fr 1fr 1fr;font-size:9pt;align-items:center}
.fd .comp .l>div{padding:3.8mm 4mm;border-top:1px solid #eef2f7}
.fd .comp .h>div{background:${NAVY};color:#fff;font-weight:800;border-top:0}
.fd .comp .h>div:last-child{background:${GOLD};color:${NAVY}}
.fd .comp .l>div:first-child{font-weight:700;color:${NAVY}}
.fd .comp .nao{color:#94a3b8}
.fd .comp .sim{color:#047857;font-weight:700}

.fd .apoio{margin-top:8mm;display:flex;gap:4mm;align-items:center;padding:4.5mm 5mm;border-radius:4mm;background:#f1f5fb;border-left:1.6mm solid ${GOLD}}
.fd .apoio b{color:${NAVY};font-size:10.5pt;line-height:1.35}

.fd .rodape{position:absolute;left:0;right:0;bottom:0;height:46mm;background:${NAVY};color:#fff;display:flex;justify-content:space-between;align-items:center;padding:0 16mm}
.fd .rodape .t{font-size:9pt;color:#cbd5e1;line-height:1.7}
.fd .rodape .t strong{display:block;font-size:14pt;color:#fff;margin-bottom:1.5mm;font-weight:900}
.fd .rodape .t em{font-style:normal;color:${GOLD};font-weight:700}
.fd .rodape .q{display:flex;gap:4mm;align-items:center}
.fd .rodape .q p{margin:0;text-align:right;font-size:9pt;font-weight:700;line-height:1.35;max-width:34mm}
.fd .rodape .q img{width:27mm;height:27mm;background:#fff;border-radius:3mm;padding:1.8mm}
`;

const Icone = ({ d }: { d: string }) => <svg viewBox="0 0 24 24"><path d={d} /></svg>;

const BENEFICIOS = [
  { t: "Triagem com tecnologia", d: "Cruzamos perfil comportamental, curso e disponibilidade para entregar candidatos alinhados à sua vaga.", i: "M3 4h18l-7 8v6l-4 2v-8L3 4z" },
  { t: "Tudo digital, sem papel", d: "Contrato, plano de atividades e documentos assinados digitalmente, em um só lugar.", i: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5M9 13h6M9 17h6" },
  { t: "Seguro e conformidade", d: "Seguro contra acidentes pessoais incluso e processo conforme a Lei nº 11.788/2008.", i: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4" },
  { t: "Acompanhamento contínuo", d: "Avaliações semestrais e suporte humano de um especialista da sua região.", i: "M4 19V9M10 19V5M16 19v-7M22 19H2" },
];

const PASSOS = [
  { t: "Você conta o que precisa", d: "Cargo, perfil e horário. A Smarter divulga a vaga nos nossos canais e na rede de instituições parceiras." },
  { t: "Triagem com tecnologia", d: "Nossa plataforma cruza perfil comportamental, curso e disponibilidade para selecionar os candidatos mais alinhados." },
  { t: "Você entrevista e escolhe", d: "Recebe apenas os perfis pré-selecionados. A decisão final é sempre da sua empresa." },
  { t: "Documentação, seguro e acompanhamento", d: "TCE, plano de atividades, seguro e convênio com a instituição de ensino, tudo digital. Depois, avaliações semestrais e gestão do encerramento." },
];

const COMPARACAO = [
  ["Divulgar a vaga e triar candidatos", "Por sua conta", "Incluído"],
  ["Contrato, seguro e documentos", "Por sua conta", "Incluído"],
  ["Convênio com a instituição de ensino", "Por sua conta", "Incluído"],
  ["Avaliações e acompanhamento", "Por sua conta", "Incluído"],
];

export function FolderView({ unidade, qrCadastro, qrApresentacao }: FolderProps) {
  return (
    <div className="fd">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      {/* FRENTE */}
      <section className="pg">
        <div className="hero">
          <div className="top">
            <div className="marca"><img src="/logo-branca.png" alt="" /><b>Smarter <i>Estágios</i></b></div>
            {unidade && <span className="pill">UNIDADE {unidade.cidade.toUpperCase()}</span>}
          </div>
          <div className="eyebrow">PARA EMPRESAS</div>
          <h1>Estagiários certos para a sua empresa. <span>Sem burocracia.</span></h1>
          <p className="sub">A gente seleciona os candidatos e cuida do contrato, do seguro e do acompanhamento. Você só escolhe quem quer entrevistar.</p>
          <div className="stats">
            <div className="stat"><b>7 a 15 dias úteis</b><small>em média, da definição do perfil ao estagiário contratado</small></div>
            <div className="stat"><b>100% digital</b><small>vagas, documentos e assinaturas sem papel</small></div>
            <div className="stat"><b>Seguro incluso</b><small>e processo conforme a Lei do Estágio</small></div>
          </div>
        </div>

        <div className="meio">
          <h2>O que a Smarter faz pela sua empresa<span /></h2>
          <div className="grade">
            {BENEFICIOS.map((b) => (
              <div className="card" key={b.t}>
                <div className="ico"><Icone d={b.i} /></div>
                <div><b>{b.t}</b><p>{b.d}</p></div>
              </div>
            ))}
          </div>
        </div>

        <div className="cta">
          <div>
            <h3>Cadastre sua empresa<br />em 2 minutos</h3>
            <p>Aponte a câmera do celular para o QR code.</p>
            <div className="passos"><i>1 Escaneie</i>→<i>2 Preencha</i>→<i>3 Receba os perfis</i></div>
          </div>
          <div className="qrbox"><img src={qrCadastro} alt="QR code para cadastrar a empresa" /><small>CADASTRO RÁPIDO</small></div>
        </div>
      </section>

      {/* VERSO */}
      <section className="pg">
        <div className="vtopo">
          <div className="marca"><img src="/logo-branca.png" alt="" /><b>Smarter <i>Estágios</i></b></div>
          <h2>Como funciona, <span>do pedido ao estagiário</span></h2>
        </div>

        <div className="corpo">
          <div className="passos-l">
            {PASSOS.map((p, i) => (
              <div className="p" key={p.t}><div className="n">{i + 1}</div><div><b>{p.t}</b><span>{p.d}</span></div></div>
            ))}
          </div>

          <div className="comp">
            <div className="l h"><div>Etapa</div><div>Contratando sozinho</div><div>Com a Smarter</div></div>
            {COMPARACAO.map((r) => (
              <div className="l" key={r[0]}><div>{r[0]}</div><div className="nao">{r[1]}</div><div className="sim">✓ {r[2]}</div></div>
            ))}
          </div>

          <div className="apoio"><b>Um especialista da sua região acompanha a sua empresa do início ao fim.</b></div>
        </div>

        <div className="rodape">
          <div className="t">
            <strong>{unidade ? `Smarter Estágios · ${unidade.cidade}/${unidade.uf}` : "Smarter Estágios"}</strong>
            {unidade && unidade.contato.length > 0 ? unidade.contato.map((c) => <div key={c}>{c}</div>) : <div>sistema.smarterestagios.com.br</div>}
          </div>
          <div className="q">
            <p>Conheça a apresentação completa</p>
            <img src={qrApresentacao} alt="QR code da apresentação" />
          </div>
        </div>
      </section>
    </div>
  );
}
