/**
 * WhatsApp automático da Lia para EMPRESAS do CRM das unidades (funções puras, testáveis).
 * A Lia só faz a mensagem de saída (até 3, com intervalo). Se a empresa responder, o Sales (Alizo) assume.
 * Limite por número conectado (cada unidade tem o seu): 6/dia, 1h entre envios — ver lib/franquia/whatsapp-auto-regras.ts.
 */
import { primeiroNome } from "../franquia/sdr/mensagens";

export const TIPO_ENVIO_EMPRESA = "EMPRESA_WHATSAPP";
export const TIPO_PAUSA_EMPRESA = "EMPRESA_WHATSAPP_PAUSA";
export const TIPO_PASSOU_EMPRESA = "EMPRESA_WHATSAPP_PASSOU";
export const TIPO_PULADO_EMPRESA = "EMPRESA_WHATSAPP_PULADO";
export const TIPO_FALHA_EMPRESA = "EMPRESA_WHATSAPP_FALHA";
export const TOTAL_PASSOS_EMPRESA = 3;
/** Dias depois do envio anterior para o passo seguinte (índice 0 = passo 2). */
export const DIAS_ENTRE_PASSOS = [7, 14];
export const MAX_ENVIOS_POR_RODADA = 14;

/** Celular brasileiro (WhatsApp): DDI 55 + DDD + 9 + 8 dígitos. Fixo não tem WhatsApp. */
export function ehCelularBR(t: string | null | undefined): boolean {
  let d = String(t || "").replace(/\D/g, "");
  if (d.length === 11) d = "55" + d;
  return d.length === 13 && d.startsWith("55") && d[4] === "9";
}

/** Primeiro número da lista que for celular (WhatsApp antes de telefone). */
export function celularDoLead(whatsapp: string | null | undefined, telefone: string | null | undefined): string | null {
  for (const t of [whatsapp, telefone]) if (ehCelularBR(t)) return String(t);
  return null;
}

/** Qual passo enviar agora? null = nenhum (cadência concluída ou ainda não é a hora). */
export function passoDevidoEmpresa(enviados: number, ultimoEnvioEm: Date | null, agora: Date): number | null {
  if (enviados >= TOTAL_PASSOS_EMPRESA) return null;
  if (enviados === 0) return 1;
  if (!ultimoEnvioEm) return null;
  const dias = (agora.getTime() - ultimoEnvioEm.getTime()) / 86_400_000;
  return dias >= DIAS_ENTRE_PASSOS[enviados - 1] ? enviados + 1 : null;
}

/** Empresa respondeu ou um humano contatou depois do último envio da Lia: a Lia para. */
export function atendimentoAssumido(ultimoContato: Date | null, ultimoEnvioEm: Date | null): boolean {
  if (!ultimoContato) return false;
  return !ultimoEnvioEm || ultimoContato.getTime() > ultimoEnvioEm.getTime();
}

export const chaveIdempotenciaEmpresa = (leadId: string, passo: number) => `empresa-${leadId}-p${passo}`;

export interface ContextoEmpresa { empresa: string; contato?: string | null; unidadeCidade?: string | null; link?: string | null }

/** "PEDERNEIRAS" -> "Pederneiras" (a base tem cidades em CAIXA ALTA). */
export function cidadeBonita(c: string): string {
  const t = c.trim();
  if (t !== t.toUpperCase()) return t;
  return t.toLocaleLowerCase("pt-BR").replace(/(^|[\s/-])(\p{L})/gu, (_m, a, b) => a + b.toLocaleUpperCase("pt-BR")).replace(/\b(Da|De|Do|Das|Dos)\b/g, (m) => m.toLowerCase());
}

/** Nome da empresa para a frase: sem espaços sobrando e, se for longo (descrição de atividade colada), cortado no primeiro separador. */
export function nomeEmpresaCurto(nome: string | null | undefined): string {
  const t = (nome || "").replace(/\s+/g, " ").trim();
  if (t.length <= 45) return t;
  const m = /\s*[\/|,;(]|\s[-–—]\s/.exec(t.slice(8));
  if (m) return t.slice(0, 8 + m.index).trim();
  const corte = t.slice(0, 45);
  return corte.slice(0, Math.max(corte.lastIndexOf(" "), 8)).trim();
}

/** Nomes com menos de 3 letras (ex.: "Am") costumam ser lixo do Maps: não recebem mensagem automática. */
export function nomeEmpresaValido(nome: string | null | undefined): boolean {
  return (nome || "").replace(/[^\p{L}]/gu, "").length >= 3;
}

export function mensagemEmpresa(passo: number, c0: ContextoEmpresa): string {
  const c = { ...c0, empresa: nomeEmpresaCurto(c0.empresa) };
  const nome = c.contato ? primeiroNome(c.contato) : "";
  const oi = nome ? `Olá, ${nome}!` : "Olá!";
  const cidade = c.unidadeCidade ? `, unidade ${cidadeBonita(c.unidadeCidade)}` : "";
  const link = c.link ? `\n\nSe quiser ver antes, preparamos uma apresentação rápida: ${c.link}` : "";
  switch (passo) {
    case 1:
      return `${oi} Aqui é da Smarter Estágios${cidade}. Ajudamos empresas da região a contar com estagiários sem burocracia: a gente seleciona os candidatos e cuida do contrato, do seguro e do acompanhamento.\n\nPosso te explicar como funciona para a ${c.empresa}?${link}\n\nSe preferir não receber mensagens, é só me avisar.`;
    case 2:
      return `${oi} Passando para saber se a ${c.empresa} chegou a pensar em contar com estagiários. Se fizer sentido, explico como funciona em poucos minutos por aqui mesmo. Se não for o momento, sem problema.`;
    case 3:
      return `${oi} Não quero incomodar, então este é meu último contato. Se a ${c.empresa} precisar de estagiários no futuro, é só me chamar por aqui que retomamos. Obrigado!`;
    default:
      return "";
  }
}
