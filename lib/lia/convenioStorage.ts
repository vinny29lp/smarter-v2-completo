/** Documentos de convênio das IES: bucket PRIVADO do Supabase (só o admin acessa, por URL assinada de curta duração). */
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

const BUCKET = "convenios-ies";

function cliente() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase não configurado.");
  return createClient(url, key, { auth: { persistSession: false } });
}

async function garantirBucket(sb: ReturnType<typeof cliente>) {
  const { data } = await sb.storage.getBucket(BUCKET);
  if (!data) await sb.storage.createBucket(BUCKET, { public: false, fileSizeLimit: 15 * 1024 * 1024 });
}

const limpaNome = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80) || "documento";

export async function enviarDocConvenio(instituicaoId: string, nome: string, tipo: string, buffer: Buffer): Promise<string> {
  const sb = cliente();
  await garantirBucket(sb);
  const path = `${instituicaoId}/${randomUUID()}_${limpaNome(nome)}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, buffer, { contentType: tipo || "application/octet-stream", upsert: false });
  if (error) throw new Error("Falha no upload: " + error.message);
  return path;
}

export async function urlAssinadaConvenio(path: string, segundos = 120): Promise<string | null> {
  const sb = cliente();
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, segundos);
  return error ? null : data?.signedUrl || null;
}

export async function removerDocConvenio(path: string) {
  await cliente().storage.from(BUCKET).remove([path]).catch(() => {});
}
