import type { Metadata } from "next";
import FormLead from "./FormLead";

export const metadata: Metadata = {
  title: "Franquia Smarter Estágios | Quero conhecer",
  description: "Abra a sua agência de estágios com sistema próprio, treinamento e equipe digital. Deixe seus dados e receba o contato de um consultor.",
  robots: { index: false, follow: false },
};

const PONTOS = [
  ["📈", "Operação de estágios recorrente", "Um negócio com receita mensal, ligado às empresas e instituições da sua região."],
  ["🖥️", "Sistema próprio", "A plataforma da Smarter organiza vagas, contratos, assinaturas e cobranças."],
  ["🤖", "Equipe digital ao seu lado", "Funcionários digitais ajudam na prospecção, na triagem e no atendimento."],
  ["🎓", "Treinamento completo", "Você é guiado do primeiro acesso até a unidade começar a operar."],
];

export default function QueroConhecer() {
  return (
    <main className="min-h-screen bg-[#0A1A40] text-white">
      <div className="mx-auto max-w-5xl px-5 py-8 md:py-14">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/logo-smarter-white-vertical.png" alt="Smarter Estágios" className="h-10 w-auto" />
        {/* No celular o formulário vem logo após o título; no desktop fica numa coluna ao lado. */}
        <div className="mt-8 grid gap-8 md:grid-cols-2 md:gap-x-12 md:gap-y-6">
          <section className="md:col-start-1 md:row-start-1">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-[#FAA419]">Franquia Smarter Estágios</p>
            <h1 className="mt-2 text-3xl font-extrabold leading-tight md:text-5xl">Abra a sua agência de estágios.</h1>
            <p className="mt-4 text-base text-white/80 md:text-lg">Deixe seus dados e um consultor apresenta o modelo, os números e as condições para a sua região.</p>
          </section>
          <section className="md:col-start-2 md:row-span-2 md:row-start-1"><FormLead /></section>
          <ul className="space-y-4 md:col-start-1 md:row-start-2">
            {PONTOS.map(([i, t, d]) => (
              <li key={t} className="flex gap-3">
                <span className="text-2xl" aria-hidden>{i}</span>
                <span><b className="block">{t}</b><span className="text-sm text-white/70">{d}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-10 text-center text-xs text-white/50">Smarter Estágios · Seus dados são usados só para o contato sobre a franquia.</p>
      </div>
    </main>
  );
}
