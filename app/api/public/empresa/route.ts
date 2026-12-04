import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { checkRateLimit, getClientIpFromRequest } from "@/lib/rate-limit";
import { enviarConfirmacaoCadastroEmpresa, enviarNotificacaoNovoLead } from "@/lib/email";
import { getSystemConfig } from "@/lib/getConfig";

const _rawAppUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
const APP_URL = (_rawAppUrl && !_rawAppUrl.includes("localhost") && !_rawAppUrl.includes("127.0.0"))
  ? _rawAppUrl.replace(/\/$/, "")
  : "https://sistema.smarterestagios.com.br";
const escHtml = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

export async function POST(req: Request) {
  // Formulário público: limita por IP (5 cadastros por 10 minutos) para evitar spam e envio de e-mail em massa
  if (!checkRateLimit(getClientIpFromRequest(req), "public_empresa", 5, 10 * 60_000)) {
    return NextResponse.json({ error: "Muitas tentativas. Aguarde alguns minutos e tente novamente." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  if (!body.name || !body.cnpj || !body.email) {
    return NextResponse.json({ error: "Dados obrigatórios faltando." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email))) {
    return NextResponse.json({ error: "E-mail inválido." }, { status: 400 });
  }

  // Verificar CNPJ duplicado comparando só os dígitos (com ou sem pontuação é a mesma empresa)
  const digitos = String(body.cnpj).replace(/\D/g, "");
  if (digitos.length !== 14) return NextResponse.json({ error: "CNPJ inválido." }, { status: 400 });
  const duplicada = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM companies WHERE regexp_replace(cnpj, '[^0-9]', '', 'g') = ${digitos} LIMIT 1`;
  if (duplicada.length > 0) return NextResponse.json({ error: "CNPJ já cadastrado." }, { status: 409 });
  body.cnpj = digitos;

  // Buscar franquia pelo ref
  let franchiseId: string | undefined;
  if (body.franchiseRef) {
    const f = await prisma.franchise.findUnique({ where: { id: body.franchiseRef } });
    if (f) franchiseId = f.id;
  }
  // Sem unidade de origem válida (link sem ?ref=): NÃO escolhe uma franquia ao acaso — o cadastro fica sem unidade,
  // visível só à Franqueadora, que direciona. (Antes caía na "primeira franquia ativa" e ia para a unidade errada.)
  if (body.franchiseRef && !franchiseId) console.warn("[cadastro-empresa] ref inválido:", String(body.franchiseRef).slice(0, 40));

  const company = await prisma.company.create({
    data: {
      name: body.name, razaoSocial: body.razaoSocial || body.name,
      cnpj: body.cnpj, setor: body.setor || "", email: body.email,
      telefone: body.telefone || "", responsavel: body.responsavel || "",
      cargoResponsavel: body.cargoResponsavel || "",
      site: body.site || "",
      endereco: body.endereco || "", bairro: body.bairro || "",
      cidade: body.cidade || "", uf: body.uf || "", cep: body.cep || "",
      status: "PENDENTE",
      pendente: true,
      franchiseId: franchiseId ?? null,
    },
  });

  // Criar lead CRM automaticamente
  await prisma.crmLead.create({
    data: {
      empresa: body.name, contato: body.responsavel, email: body.email,
      telefone: body.telefone, etapa: "novo_lead", prioridade: "alta",
      anotacao: "Lead gerado via auto-cadastro público",
      franchiseId: franchiseId ?? null, companyId: company.id,
    },
  }).catch(() => {});

  // Avisos (não derrubam o cadastro se o e-mail falhar): confirmação para a empresa e alerta para a unidade (ou Franqueadora)
  try {
    let unidadeNome: string | null = null;
    let destino: string | null = null;
    if (franchiseId) {
      const f = await prisma.franchise.findUnique({ where: { id: franchiseId }, select: { name: true, email: true } });
      unidadeNome = f?.name ?? null;
      destino = f?.email || null;
    } else {
      destino = (await getSystemConfig())?.email || null;
    }
    await Promise.allSettled([
      enviarConfirmacaoCadastroEmpresa({ email: body.email, nomeEmpresa: body.name, nomeResponsavel: body.responsavel, unidade: unidadeNome }),
      destino
        ? enviarNotificacaoNovoLead({
            destinatarioEmail: destino, nomeContato: escHtml(body.responsavel || body.name), empresa: escHtml(body.name),
            whatsapp: body.telefone ? escHtml(body.telefone) : null, email: escHtml(body.email),
            origemLabel: "auto-cadastro de empresa (aguardando sua aprovação)", leadUrl: `${APP_URL}/dashboard/empresas/${company.id}`,
          })
        : Promise.resolve(false),
    ]);
  } catch (e) {
    console.warn("[cadastro-empresa] aviso por e-mail falhou:", (e as any)?.message);
  }

  return NextResponse.json({ ok: true, companyId: company.id });
}
