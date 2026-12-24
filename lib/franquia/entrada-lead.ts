/**
 * Entrada de lead de franquia vindo de fora (Meta Ads, Zapier/Make, landing page).
 * Cria o lead já resolvido (município, score) para cair no topo da fila do SDR, sem duplicar.
 * Não envia nada ao lead: o primeiro contato sai pela fila (agente Sales / SDR).
 */
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { enviarNotificacaoNovoLead } from "@/lib/email";
import { getSystemConfig } from "@/lib/getConfig";
import { resolverLocal } from "@/lib/franquia/sdr/local";
import { calcularScore } from "@/lib/franquia/sdr/score";
import { territorioDosCodigos } from "@/lib/franquia/sdr/fila";
import { limparTelefone, type DadosLeadEntrada } from "@/lib/franquia/meta-leads";

export interface ResultadoEntrada {
  status: "criado" | "duplicado" | "invalido";
  leadId?: string;
  motivo?: string;
}

const escapar = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const sufixo = (t: string | null | undefined) => String(t || "").replace(/\D/g, "").slice(-9);

async function sino(titulo: string, mensagem: string, leadId: string) {
  try {
    const us = await prisma.user.findMany({ where: { role: "FRANQUEADORA", active: true }, select: { id: true } });
    if (us.length) await prisma.notification.createMany({ data: us.map((u) => ({ userId: u.id, titulo, mensagem, tipo: "franquia_lead", link: `/dashboard/franquia-crm/${leadId}` })) });
  } catch (e: any) {
    console.error("[franquia-entrada] sino falhou:", e?.message);
  }
}

export async function ingerirLeadFranquia(
  d: DadosLeadEntrada,
  opts: { origem: string; referencia?: string; notificar?: boolean; atendidoPeloSales?: boolean },
): Promise<ResultadoEntrada> {
  const nome = d.nome.trim().slice(0, 120);
  const telefone = limparTelefone(d.telefone);
  const email = d.email?.trim().toLowerCase() || null;
  if (!nome) return { status: "invalido", motivo: "Sem nome." };
  if (!telefone && !email) return { status: "invalido", motivo: "Sem telefone nem e-mail válidos." };

  // duplicado: mesmo e-mail ou mesmo telefone (compara os 9 últimos dígitos, ignora máscara)
  const candidatos = await prisma.franquiaLead.findMany({
    where: { OR: [...(email ? [{ email }] : []), ...(telefone ? [{ telefone: { not: null } }] : [])] },
    select: { id: true, email: true, telefone: true },
  });
  const dup = candidatos.find((c) => (email && c.email?.toLowerCase() === email) || (telefone && sufixo(c.telefone) === sufixo(telefone)));
  const resumoExtras = d.extras.map((e) => `${e.pergunta}: ${e.resposta}`).join(" | ");
  const origemNome = opts.origem === "whatsapp_sales" ? "WhatsApp (Sales)" : opts.origem;
  const origemTxt = opts.referencia ? `${origemNome} · ${opts.referencia}` : origemNome;
  if (dup && opts.atendidoPeloSales) {
    // Quem já está no CRM chamou no WhatsApp: o Sales assume e a cadência para, para não mandar mensagem em dobro.
    const recente = await prisma.franquiaNota.findFirst({
      where: { leadId: dup.id, texto: { startsWith: "💬 Chamou no WhatsApp" }, createdAt: { gte: new Date(Date.now() - 86_400_000) } }, select: { id: true },
    });
    await prisma.franquiaNota.create({ data: { id: nanoid(), leadId: dup.id, tipo: "whatsapp", texto: `💬 Chamou no WhatsApp${opts.referencia ? ` (${opts.referencia})` : ""}. O Sales está atendendo.${resumoExtras ? ` ${resumoExtras}` : ""}`.slice(0, 1000) } });
    await prisma.franquiaLead.update({ where: { id: dup.id }, data: { cadenciaPausada: true, cadenciaProximoEm: null, ultimoContato: new Date() } });
    if (!recente && opts.notificar !== false) await sino("💬 Lead de franquia chamou no WhatsApp", `${nome} está conversando com o Sales.`, dup.id);
    return { status: "duplicado", leadId: dup.id };
  }
  if (dup) {
    await prisma.franquiaNota.create({
      data: { id: nanoid(), leadId: dup.id, tipo: "nota", texto: `🔁 Preencheu de novo o formulário (${origemTxt}).${resumoExtras ? ` ${resumoExtras}` : ""}`.slice(0, 1000) },
    });
    // Quem já está no CRM voltou a se interessar: avisa a Matriz (antes ficava só uma nota escondida na ficha).
    try {
      const nomeDup = await prisma.franquiaLead.findUnique({ where: { id: dup.id }, select: { nomeCompleto: true } });
      const us = await prisma.user.findMany({ where: { role: "FRANQUEADORA", active: true }, select: { id: true } });
      if (us.length) {
        await prisma.notification.createMany({
          data: us.map((u) => ({
            userId: u.id, titulo: "🔁 Lead de franquia voltou a se cadastrar",
            mensagem: `${nomeDup?.nomeCompleto || nome} preencheu o formulário de novo (${origemTxt}). Já está no CRM: retome o contato.`,
            tipo: "franquia_lead", link: `/dashboard/franquia-crm/${dup.id}`,
          })),
        });
      }
    } catch (e: any) {
      console.error("[franquia-entrada] aviso de reenvio falhou:", e?.message);
    }
    return { status: "duplicado", leadId: dup.id };
  }

  const munis = await prisma.territorioMunicipio.findMany({ select: { codigoIbge: true, nome: true, uf: true } });
  const muni = resolverLocal(d.cidade, d.estado, munis);
  const local = muni ? (await territorioDosCodigos([muni.codigoIbge])).get(muni.codigoIbge) ?? null : null;
  const res = calcularScore({
    temTelefone: !!telefone, temEmail: !!email, localResolvido: !!muni, vagasNaCidade: local ? local.vagas : null,
    origem: opts.origem, optIn: true,
  });
  const id = nanoid();
  await prisma.franquiaLead.create({
    data: {
      id, nomeCompleto: nome, email, telefone, cidade: d.cidade?.slice(0, 120) || null, estado: d.estado?.slice(0, 60) || null,
      etapa: opts.atendidoPeloSales ? "primeiro_contato" : "novo_lead", situacao: "ativo", origem: opts.origem, leadFrio: false, optIn: true, etapaChangedAt: new Date(),
      ...(opts.atendidoPeloSales ? { cadenciaPausada: true, ultimoContato: new Date() } : {}),
      codigoIbge: muni?.codigoIbge ?? null, scoreSdr: res.score, temperatura: res.temperatura,
      anotacao: resumoExtras ? resumoExtras.slice(0, 1000) : null,
    },
  });
  await prisma.franquiaNota.create({
    data: { id: nanoid(), leadId: id, tipo: "nota", texto: `📥 Lead recebido por ${origemTxt}.${resumoExtras ? ` ${resumoExtras}` : ""}`.slice(0, 1000) },
  });

  if (opts.notificar !== false) {
    await sino("🆕 Novo lead de franquia", `${nome}${d.cidade ? ` · ${d.cidade}` : ""}${opts.atendidoPeloSales ? " · em atendimento com o Sales no WhatsApp" : ""}`, id);
    try {
      const cfg = await getSystemConfig();
      const base = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
      if (cfg?.email) {
        await enviarNotificacaoNovoLead({
          destinatarioEmail: cfg.email,
          nomeContato: escapar(nome),
          empresa: escapar(`Franquia — ${muni ? `${muni.nome}/${muni.uf}` : d.cidade || "cidade não informada"}${local ? ` (${local.vagas} vaga(s))` : ""}`),
          whatsapp: telefone,
          email,
          origemLabel: escapar(opts.origem === "meta_ads" ? "Meta Ads" : opts.origem === "whatsapp_sales" ? "WhatsApp (Sales)" : origemTxt),
          leadUrl: base ? `${base}/dashboard/franquia-crm/${opts.atendidoPeloSales ? id : "sdr"}` : undefined,
        });
      }
    } catch (e: any) {
      console.error("[franquia-entrada] aviso ao admin falhou:", e?.message);
    }
  }
  return { status: "criado", leadId: id };
}
