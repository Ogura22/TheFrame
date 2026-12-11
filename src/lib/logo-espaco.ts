import { createClient } from "@/lib/supabase/client";

// Padrões da logomarca do espaço (white label). Exibição: até 36 px de altura
// e 180 px de largura no topo da tela do cliente, sobre fundo claro.
export const LOGO = {
  tipos: ["image/png", "image/webp", "image/jpeg"],
  tamanhoMax: 1024 * 1024, // 1 MB
  alturaMin: 80, // px, para ficar nítida em telas de alta densidade
  larguraMin: 80,
  proporcaoMax: 6, // largura até 6x a altura
  recomendado: "600 × 150 px (proporção 4:1)",
  exibicao: { altura: 36, largura: 180 },
} as const;

const BUCKET = "marcas";

function dimensoes(file: File) {
  return new Promise<{ w: number; h: number }>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível ler a imagem."));
    };
    img.src = url;
  });
}

/** Mensagem de erro se o arquivo não segue o padrão, ou null. */
export async function validarLogo(file: File): Promise<string | null> {
  if (!(LOGO.tipos as readonly string[]).includes(file.type)) {
    return "Use PNG (de preferência com fundo transparente), WebP ou JPG.";
  }
  if (file.size > LOGO.tamanhoMax) return "A logo pode ter no máximo 1 MB.";
  let d: { w: number; h: number };
  try {
    d = await dimensoes(file);
  } catch {
    return "Não foi possível ler a imagem. Tente outro arquivo.";
  }
  if (d.h < LOGO.alturaMin || d.w < LOGO.larguraMin) {
    return `A logo está pequena (${d.w} × ${d.h} px). Envie com pelo menos ${LOGO.alturaMin} px de altura.`;
  }
  if (d.h > d.w) {
    return "A logo está na vertical. Use a versão horizontal ou quadrada.";
  }
  if (d.w / d.h > LOGO.proporcaoMax) {
    return "A logo está muito alongada. Use até 6 vezes mais larga do que alta.";
  }
  return null;
}

/** Envia a logo, grava no espaço e apaga a anterior. Devolve a nova URL. */
export async function trocarLogo(file: File, espacoId: string, anterior: string | null) {
  const supabase = createClient();
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const caminho = `${espacoId}/logo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(caminho, file, { contentType: file.type });
  if (error) throw new Error(error.message);
  const url = supabase.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;

  const { error: erroRpc } = await supabase.rpc("definir_logo_espaco", { p_url: url });
  if (erroRpc) {
    await supabase.storage.from(BUCKET).remove([caminho]);
    throw new Error(erroRpc.message);
  }
  if (anterior) await apagarArquivo(anterior);
  return url;
}

/** Remove a logo do espaço (volta a mostrar o nome em texto). */
export async function removerLogo(atual: string) {
  const { error } = await createClient().rpc("definir_logo_espaco", { p_url: null });
  if (error) throw new Error(error.message);
  await apagarArquivo(atual);
}

async function apagarArquivo(url: string) {
  const marcador = `/object/public/${BUCKET}/`;
  if (!url.includes(marcador)) return;
  await createClient()
    .storage.from(BUCKET)
    .remove([decodeURIComponent(url.split(marcador)[1])]);
}
