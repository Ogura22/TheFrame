import { createClient } from "@/lib/supabase/client";

export const MAX_FOTOS_SALA = 3;
export const TAMANHO_MAX_FOTO = 5 * 1024 * 1024;
export const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"];

const BUCKET = "salas";

/** Mensagem de erro se o arquivo não puder ser usado como foto, ou null. */
export function validarFoto(file: File): string | null {
  if (!TIPOS_FOTO.includes(file.type)) return "Use fotos em JPG, PNG ou WebP.";
  if (file.size > TAMANHO_MAX_FOTO) return "Cada foto pode ter no máximo 5 MB.";
  return null;
}

/** Envia a foto para <espaco>/<sala>/ e devolve a URL pública. */
export async function enviarFotoSala(file: File, espacoId: string, salaId: string) {
  const supabase = createClient();
  const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
  const caminho = `${espacoId}/${salaId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, file, {
    contentType: file.type,
  });
  if (error) throw new Error(error.message);
  return supabase.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;
}

/** Apaga do storage as fotos a partir das URLs públicas (melhor esforço). */
export async function apagarFotosSala(urls: string[]) {
  const marcador = `/object/public/${BUCKET}/`;
  const caminhos = urls
    .map((u) => (u.includes(marcador) ? decodeURIComponent(u.split(marcador)[1]) : null))
    .filter((c): c is string => !!c);
  if (caminhos.length === 0) return;
  await createClient().storage.from(BUCKET).remove(caminhos);
}

/** Grava a lista de fotos da sala (ordem = ordem do carrossel). */
export async function salvarFotosSala(salaId: string, fotos: string[]) {
  const { error } = await createClient()
    .from("salas")
    .update({ fotos })
    .eq("id", salaId);
  if (error) throw new Error(error.message);
}
