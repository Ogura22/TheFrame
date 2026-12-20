import "server-only";
import { createHash } from "crypto";
import type { NextRequest } from "next/server";
import type { createAdminClient } from "@/lib/supabase/admin";
import {
  MODELO_PADRAO,
  gerarAnexo,
  preencherContrato,
  type DadosAnexo,
  type DadosEspacoContrato,
  type DadosLocatario,
} from "@/lib/contrato";

type Admin = ReturnType<typeof createAdminClient>;

export interface ContratoVigente {
  id: string;
  versao: number;
  texto_modelo: string;
}

async function ultimaVersao(admin: Admin, espacoId: string) {
  const { data } = await admin
    .from("contratos")
    .select("id, versao, texto_modelo")
    .eq("espaco_id", espacoId)
    .not("texto_modelo", "is", null)
    .order("versao", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as ContratoVigente | null) ?? null;
}

/**
 * Versão vigente do contrato do espaço. Se o espaço ainda não publicou
 * nenhuma, o modelo padrão vira a versão 1 (gravada no banco para que os
 * aceites apontem para um texto fixo).
 */
export async function contratoVigente(admin: Admin, espacoId: string) {
  const atual = await ultimaVersao(admin, espacoId);
  if (atual) return atual;
  const { data } = await admin
    .from("contratos")
    .insert({ espaco_id: espacoId, versao: 1, texto_modelo: MODELO_PADRAO })
    .select("id, versao, texto_modelo")
    .single();
  // Outra requisição criou a versão 1 ao mesmo tempo: usa a dela.
  return (data as ContratoVigente | null) ?? (await ultimaVersao(admin, espacoId));
}

/** IP de quem fez a requisição (na Vercel, o primeiro do x-forwarded-for). */
export function ipDaRequisicao(request: NextRequest) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "desconhecido"
  );
}

function sha256(texto: string) {
  return createHash("sha256").update(texto, "utf8").digest("hex");
}

/**
 * Registra o aceite eletrônico de uma reserva: o contrato geral (uma vez por
 * versão) e o Anexo de Uso Eventual da reserva, com o texto exato, o hash,
 * a data/hora, o IP e o navegador. Lança erro se não conseguir gravar: sem
 * aceite registrado a reserva não pode seguir.
 */
export async function registrarAceitesDaReserva(
  admin: Admin,
  dados: {
    contrato: ContratoVigente;
    clienteId: string;
    locatario: DadosLocatario;
    espaco: DadosEspacoContrato;
    reservaId: string;
    anexo: DadosAnexo;
    request: NextRequest;
  }
) {
  const { contrato, clienteId, locatario, espaco, reservaId, anexo, request } = dados;
  const ip = ipDaRequisicao(request);
  const userAgent = request.headers.get("user-agent") ?? null;

  const { data: jaAceito } = await admin
    .from("aceites_contrato")
    .select("id")
    .eq("usuario_id", clienteId)
    .eq("contrato_id", contrato.id)
    .eq("tipo", "contrato")
    .limit(1)
    .maybeSingle();

  const registros = [];
  if (!jaAceito) {
    const texto = preencherContrato(contrato.texto_modelo, locatario, espaco);
    registros.push({
      tipo: "contrato",
      usuario_id: clienteId,
      contrato_id: contrato.id,
      versao: contrato.versao,
      reserva_id: reservaId,
      texto,
      hash_contrato: sha256(texto),
      ip,
      user_agent: userAgent,
    });
  }
  const textoAnexo = gerarAnexo(locatario, espaco, anexo);
  registros.push({
    tipo: "anexo",
    usuario_id: clienteId,
    contrato_id: contrato.id,
    versao: contrato.versao,
    reserva_id: reservaId,
    texto: textoAnexo,
    hash_contrato: sha256(textoAnexo),
    ip,
    user_agent: userAgent,
  });

  const { error } = await admin.from("aceites_contrato").insert(registros);
  if (error) throw new Error(`Falha ao registrar o aceite do contrato: ${error.message}`);
}

/** Política de cancelamento do espaço, para o texto do anexo. */
export async function politicaDoAnexo(admin: Admin, espacoId: string) {
  const { data } = await admin
    .from("politicas_cancelamento")
    .select("horas_antecedencia_gratuita, percentual_cobrado_fora_prazo")
    .eq("espaco_id", espacoId)
    .maybeSingle();
  return {
    horasCancelamentoGratuito: data?.horas_antecedencia_gratuita ?? 48,
    percentualRetido: data?.percentual_cobrado_fora_prazo ?? 100,
  };
}
