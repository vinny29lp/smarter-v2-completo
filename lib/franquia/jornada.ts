/** Jornada de fechamento de franquia: ativação após assinatura do contrato (idempotente). */
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { buscarStatusAutentique } from "@/lib/autentique";
import { enviarManualImplantacao } from "@/lib/email";
import { sincronizarFranquiaAlizo } from "@/lib/alizo/provisionar";
import { normalizarRegioes } from "@/lib/onboarding/regras";
import { registrarIsencao } from "./isencao-sistema";
import { regioesDoCadastro, semUf, type CadastroFranquia } from "./cadastro";

const _raw = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
export const APP_URL = (_raw && !_raw.includes("localhost") && !_raw.includes("127.0.0")) ? _raw.replace(/\/$/, "") : "https://sistema.smarterestagios.com.br";

export const gerarToken = () => crypto.randomBytes(18).toString("base64url");

async function avisarMatriz(titulo: string, mensagem: string, link: string) {
  const us = await prisma.user.findMany({ where: { role: "FRANQUEADORA", active: true }, select: { id: true } });
  if (us.length) await prisma.notification.createMany({ data: us.map(u => ({ userId: u.id, titulo, mensagem, tipo: "franquia_jornada", link })) }).catch(() => {});
}

async function nota(leadId: string, texto: string) {
  await prisma.franquiaNota.create({ data: { leadId, tipo: "alerta", texto } as any }).catch(() => {});
}

/** Prazo entre a assinatura validada pelo provedor e a liberação do acesso. */
export const ESPERA_ATIVACAO_MS = 24 * 60 * 60 * 1000;
const TIPO_ATIVACAO = "FRANQUIA_ATIVACAO"; // fila em automacao_envios; `detalhe`: aguardando | processando|<quando> | convite_pendente|<n> | concluido|<quando>
const MAX_CONVITES = 5;
const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/** Assinatura confirmada no Autentique: registra e agenda a liberação. Não cria unidade nem acesso. */
export async function registrarAssinatura(leadId: string, assinadoEm: Date): Promise<boolean> {
  const novo = await prisma.$transaction(async (tx) => {
    const claim = await tx.franquiaLead.updateMany({
      where: { id: leadId, contratoAssinadoEm: null, contratoDocId: { not: null } },
      data: { contratoAssinadoEm: assinadoEm, etapa: "fechado", situacao: "vendido", etapaChangedAt: new Date() },
    });
    if (claim.count === 0) return false;
    await tx.automacaoEnvio.create({ data: { id: `frq_ativ_${leadId}`, tipo: TIPO_ATIVACAO, refId: leadId, destinatario: "unidade", canal: "interno", detalhe: "aguardando" } });
    return true;
  });
  if (!novo) return false;
  const quando = new Date(assinadoEm.getTime() + ESPERA_ATIVACAO_MS).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  await nota(leadId, `Contrato assinado. O acesso ao sistema e ao treinamento será liberado a partir de ${quando}.`);
  await avisarMatriz("🏆 Franquia assinada!", `Acesso previsto a partir de ${quando}.`, `/dashboard/franquia-crm/${leadId}`);
  return true;
}

/**
 * 24h depois da assinatura: confere de novo no Autentique, cria ou reaproveita unidade e usuário e envia o convite.
 * Repetir não duplica cadastro, acesso nem convite.
 */
export async function liberarAcesso(leadId: string, agora = new Date()): Promise<{ ok: boolean; motivo?: string }> {
  const fila = await prisma.automacaoEnvio.findUnique({ where: { id: `frq_ativ_${leadId}` } });
  const estado = fila?.detalhe || "";
  if (!fila || estado.startsWith("concluido") || estado.startsWith("manual")) return { ok: false, motivo: "nada a fazer" };
  if (estado.startsWith("processando") && agora.getTime() - Number(estado.split("|")[1]) < 10 * 60_000) return { ok: false, motivo: "em andamento" };

  const lead = await prisma.franquiaLead.findUnique({ where: { id: leadId } });
  if (!lead?.contratoAssinadoEm || !lead.contratoDocId) return { ok: false, motivo: "sem assinatura" };
  if (agora.getTime() - lead.contratoAssinadoEm.getTime() < ESPERA_ATIVACAO_MS) return { ok: false, motivo: "aguardando 24h" };
  const c = lead.cadastro as unknown as CadastroFranquia | null;

  const trava = await prisma.automacaoEnvio.updateMany({ where: { id: fila.id, detalhe: estado }, data: { detalhe: `processando|${agora.getTime()}` } });
  if (trava.count === 0) return { ok: false, motivo: "em andamento" };
  const marcar = (detalhe: string) => prisma.automacaoEnvio.update({ where: { id: fila.id }, data: { detalhe } });
  const parar = async (motivo: string) => {
    await marcar(`manual|${motivo}`.slice(0, 200));
    await nota(leadId, `Acesso NÃO liberado automaticamente: ${motivo}.`);
    await avisarMatriz("⚠️ Liberar unidade manualmente", `${lead.nomeCompleto}: ${motivo}.`, `/dashboard/franquia-crm/${leadId}`);
    return { ok: false, motivo };
  };
  const convites = estado.startsWith("convite_pendente") ? Number(estado.split("|")[1]) || 0 : 0;

  try {
    if (!c) return await parar("sem cadastro para criar a unidade");
    const email = c.email.trim().toLowerCase();
    // Assinatura precisa continuar válida no provedor no momento da liberação.
    const st = await buscarStatusAutentique(lead.contratoDocId);
    if (!assinouFranqueado(st.signers, email)) return await parar("a assinatura não está válida no Autentique");

    let franchiseId = lead.franchiseId;
    let senha: string | undefined;
    const existente = await prisma.user.findUnique({ where: { email } });
    if (existente) {
      const f = existente.franchiseId ? await prisma.franchise.findUnique({ where: { id: existente.franchiseId } }) : null;
      const mesmoDono = !!f && ((!!digitos(c.cpf) && digitos(f.cpf) === digitos(c.cpf)) || (!!digitos(c.cnpj) && digitos(f.cnpj) === digitos(c.cnpj)));
      if (existente.role !== "FRANQUEADO" || !mesmoDono || f!.status !== "ATIVO" || !existente.active) return await parar("o e-mail já pertence a outro cadastro");
      franchiseId = f!.id;
      // Conta criada por esta liberação e ainda sem convite: gera nova senha. Conta anterior: a senha não muda.
      if (lead.franchiseId === f!.id && !lead.manualEnviadoEm && !existente.lastLoginAt) {
        senha = novaSenha();
        await prisma.user.update({ where: { id: existente.id }, data: { password: await bcrypt.hash(senha, 10) } });
      }
    } else {
      senha = novaSenha();
      const hash = await bcrypt.hash(senha, 10);
      const unidades = await prisma.franchise.findMany({
        where: { OR: [{ email: { equals: email, mode: "insensitive" } }, ...(c.cnpj ? [{ cnpj: c.cnpj }] : []), ...(c.cpf ? [{ cpf: c.cpf }] : [])] },
      });
      const reaproveitar = unidades.length === 1 && unidades[0].email.trim().toLowerCase() === email && digitos(unidades[0].cpf) === digitos(c.cpf) && unidades[0].status === "ATIVO" ? unidades[0] : null;
      if (unidades.length && !reaproveitar) return await parar("já existe unidade com esse CPF, CNPJ ou e-mail");
      franchiseId = await prisma.$transaction(async (tx) => {
        const f = reaproveitar ?? await tx.franchise.create({
          data: {
            name: c.nomeUnidade, razaoSocial: c.razaoSocial, cnpj: c.cnpj || null, cpf: c.cpf,
            dataNasc: c.dataNasc ? new Date(c.dataNasc) : null,
            responsavel: c.nome, email, telefone: c.telefone, cidade: semUf(c.cidade), uf: c.uf, endereco: c.endereco, cep: c.cep,
            mensalidade: 250, plano: "completo",
            regioesAtuacao: normalizarRegioes(regioesDoCadastro(c)) as any,
            onboardingObrigatorio: true, quizObrigatorio: true,
          } as any,
        });
        await tx.user.create({ data: { name: c.nome, email, password: hash, role: "FRANQUEADO", franchiseId: f.id } });
        await tx.franquiaLead.update({ where: { id: leadId }, data: { franchiseId: f.id } });
        return f.id;
      });
      if (!reaproveitar && (lead.cadastro as any)?.isencaoSistema === true) {
        await registrarIsencao(franchiseId!).catch(async (e: any) => {
          console.error("[jornada] isenção:", e?.message);
          await avisarMatriz("⚠️ Isenção da primeira mensalidade não registrada", `A proposta de ${c.nome} prevê a isenção. Confira antes do fechamento do mês.`, `/dashboard/franquia-crm/${leadId}`);
        });
      }
    }
    if (lead.franchiseId !== franchiseId) await prisma.franquiaLead.update({ where: { id: leadId }, data: { franchiseId } });

    // A região reservada para o candidato passa a ser da unidade (senão a cidade conta a reserva e a unidade em dobro).
    await prisma.territorioOcupacao.updateMany({
      where: { leadId, tipo: "RESERVADA" },
      data: { franchiseId, tipo: "ATIVA", observacao: "Reserva convertida na assinatura do contrato" },
    }).catch((e: any) => console.error("[jornada] território:", e?.message));
    await sincronizarFranquiaAlizo(franchiseId!).catch((e: any) => console.error("[jornada] Alizo:", e?.message));

    if (lead.manualEnviadoEm) { await marcar(`concluido|${agora.toISOString()}`); return { ok: true }; }
    const unidade = await prisma.franchise.findUnique({ where: { id: franchiseId! }, select: { name: true } });
    const enviado = await enviarManualImplantacao({
      email, nome: c.nome, nomeUnidade: unidade!.name, senha, manualUrl: `${APP_URL}/implantacao/${lead.tokenPublico}`,
    }).catch(() => false);
    if (enviado) {
      await prisma.franquiaLead.update({ where: { id: leadId }, data: { manualEnviadoEm: agora } });
      await marcar(`concluido|${agora.toISOString()}`);
      await nota(leadId, `Acesso liberado na unidade "${unidade!.name}" e convite enviado para ${email}. A entrega na caixa de entrada não é confirmada pelo sistema.`);
    } else {
      const n = convites + 1;
      await marcar(n >= MAX_CONVITES ? "manual|convite não enviado" : `convite_pendente|${n}`);
      if (n === 1 || n >= MAX_CONVITES) await avisarMatriz("⚠️ Convite não enviado", `Acesso de ${c.nome} criado, mas o e-mail falhou${n >= MAX_CONVITES ? ". Envie manualmente" : "; haverá nova tentativa"}.`, `/dashboard/franquia-crm/${leadId}`);
    }
    return { ok: true };
  } catch (e: any) {
    await marcar(convites ? `convite_pendente|${convites}` : "aguardando").catch(() => {});
    throw e;
  }
}

const novaSenha = () => crypto.randomBytes(6).toString("hex") + "S1@";

/** True quando o signatário com o e-mail do franqueado já assinou (rejeição não conta). */
export function assinouFranqueado(signers: { email?: string; signed: boolean; rejected?: boolean }[], email: string): boolean {
  const e = email.trim().toLowerCase();
  return !!e && signers.some(x => (x.email || "").trim().toLowerCase() === e && x.signed && !x.rejected);
}

/** Consulta o Autentique: registra as assinaturas novas e libera os acessos cujo prazo de 24h venceu. */
export async function verificarContratosPendentes(agora = new Date()) {
  const pend = await prisma.franquiaLead.findMany({ where: { contratoDocId: { not: null }, contratoAssinadoEm: null }, select: { id: true, contratoDocId: true, email: true, cadastro: true }, take: 50 });
  const r = { verificados: pend.length, assinados: 0, ativados: 0, erros: 0 };
  for (const l of pend) {
    try {
      const st = await buscarStatusAutentique(l.contratoDocId!);
      // Só o franqueado precisa assinar eletronicamente (a Smarter vai com carimbo no PDF).
      const email = String((l.cadastro as any)?.email || l.email || "").trim().toLowerCase();
      if (!assinouFranqueado(st.signers, email)) continue;
      const quando = new Date(st.signers.find((x) => (x.email || "").trim().toLowerCase() === email && x.signed)?.signedAt || agora);
      if (await registrarAssinatura(l.id, isNaN(quando.getTime()) ? agora : quando)) r.assinados++;
    } catch (e: any) { r.erros++; console.error("[franquia-contratos]", l.id, e?.message); }
  }
  const fila = await prisma.automacaoEnvio.findMany({
    where: { tipo: TIPO_ATIVACAO, NOT: [{ detalhe: { startsWith: "concluido" } }, { detalhe: { startsWith: "manual" } }] },
    select: { refId: true }, take: 50,
  });
  for (const f of fila) {
    try { if ((await liberarAcesso(f.refId, agora)).ok) r.ativados++; }
    catch (e: any) { r.erros++; console.error("[franquia-ativacao]", f.refId, e?.message); }
  }
  return r;
}
