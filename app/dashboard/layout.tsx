import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { MesGate } from "@/components/MesGate";
import { LiaWidget } from "@/components/lia/LiaWidget";
import { CentralAcoes } from "@/components/lia/CentralAcoes";
import { SupportWidget } from "@/components/support/SupportWidget";
import { CoachTreino } from "@/components/lia/CoachTreino";
import { NovidadesTrilha } from "@/components/franqueados/NovidadesTrilha";
import { CaixaLiaAlerta } from "@/components/lia/CaixaLiaAlerta";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  // Segurança extra no servidor — EMPRESA e ESTUDANTE nunca devem chegar aqui
  const role = session.user.role;
  if (role === "EMPRESA")   redirect("/portal-empresa");
  if (role === "ESTUDANTE") redirect("/portal-estudante");
  // FUNCIONARIO (colaborador) é permitido — o Sidebar filtra os itens pelas permissoes

  // Bloqueio por inadimplência: unidade com acessoBloqueado (e sem tolerância vigente)
  // não acessa o dashboard. Só afeta FRANQUEADO/FUNCIONARIO da unidade — nunca a
  // FRANQUEADORA. O campo acessoBloqueado só é setado manualmente pelo admin ou pelo
  // cron quando a flag BLOQUEIO_INADIMPLENCIA_ATIVO estiver ligada (hoje: desligada).
  const franchiseId = session.user.franchiseId;
  let emTreino = false;
  if ((role === "FRANQUEADO" || role === "FUNCIONARIO") && franchiseId && franchiseId !== "FRANQUEADORA") {
    let bloqueada = false;
    let onboardingPendente = false;
    let treinando = false;
    try {
      const franchise: any = await prisma.franchise.findUnique({
        where: { id: franchiseId },
        select: { acessoBloqueado: true, bloqueioLiberadoAte: true, onboardingObrigatorio: true, onboardingConcluidoEm: true, onboardingPassos: true } as any,
      });
      const emTolerancia = franchise?.bloqueioLiberadoAte && new Date(franchise.bloqueioLiberadoAte) > new Date();
      bloqueada = !!franchise?.acessoBloqueado && !emTolerancia;
      // Franquia nova: o sistema só destrava quando o assistente de primeiro acesso da Lia estiver 100%.
      onboardingPendente = !!franchise?.onboardingObrigatorio && !franchise?.onboardingConcluidoEm;
      // Treinamento em andamento (franqueado já separou os 40 min): navega nas telas reais com o coach da Lia ao lado.
      treinando = onboardingPendente && role === "FRANQUEADO" && !!(franchise?.onboardingPassos as any)?.treino_iniciado_em;
    } catch (e) {
      // Erro de DB não pode derrubar o dashboard de toda a rede — segue sem bloquear
      console.error("[layout] Erro ao checar bloqueio:", (e as any)?.message);
    }
    // Treinamento inicial: franquia nova só entra após aprovação no quiz (≥ 8 de 10).
    // Checagem separada: se a coluna ainda não existir no banco, não derruba o bloqueio acima.
    let quizPendente = false;
    try {
      const q: any = await prisma.franchise.findUnique({ where: { id: franchiseId }, select: { quizObrigatorio: true, quizAprovadoEm: true } as any });
      quizPendente = !!q?.quizObrigatorio && !q?.quizAprovadoEm;
    } catch (e) {
      console.error("[layout] Erro ao checar quiz:", (e as any)?.message);
    }
    if (bloqueada) redirect("/bloqueado");
    if (quizPendente) redirect("/treinamento-inicial");
    if (onboardingPendente && !treinando) redirect("/onboarding");
    emTreino = treinando;
  }

  return (
    <div className="flex h-screen bg-[#f0f4f8] overflow-hidden">
      <Sidebar/>
      <div className="flex-1 flex flex-col overflow-hidden md:ml-60">
        <header className="sticky top-0 bg-white border-b border-slate-100 h-14 flex items-center justify-between px-4 md:px-7 z-30 shadow-sm">
          <h1 className="text-[16px] font-bold text-slate-800">Sistema Smarter</h1>
          <div className="flex items-center gap-3">
            <span className="text-xs bg-[#f5c400] text-[#0f2a5e] font-bold px-3 py-1.5 rounded-xl">
              {session.user.role}
            </span>
          </div>
        </header>
        <MesGate treino={emTreino}>
          <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 pb-20 md:p-7 md:pb-7">{children}</main>
        </MesGate>
      </div>
      {(role === "FRANQUEADO" || role === "FUNCIONARIO") && <CentralAcoes financeiro={role === "FRANQUEADO"} />}
      {role === "FRANQUEADO" && <LiaWidget contexto="FRANQUEADO" />}
      {emTreino && <CoachTreino />}
      {role === "FRANQUEADORA" && <CaixaLiaAlerta />}
      {role === "FRANQUEADORA" && <NovidadesTrilha />}
      {role !== "FRANQUEADO" && <SupportWidget />}
    </div>
  );
}
