"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ImageUp, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MarcaEspaco } from "@/components/marca-espaco";
import { useEspaco } from "@/lib/espaco-context";
import { createClient } from "@/lib/supabase/client";
import { LOGO, removerLogo, trocarLogo, validarLogo } from "@/lib/logo-espaco";

const REGRAS = [
  { titulo: "Formato", texto: "PNG com fundo transparente (recomendado), WebP ou JPG." },
  { titulo: "Tamanho ideal", texto: `${LOGO.recomendado}. Mínimo de ${LOGO.alturaMin} px de altura.` },
  { titulo: "Orientação", texto: "Horizontal ou quadrada. Até 6× mais larga do que alta." },
  { titulo: "Peso", texto: "Até 1 MB." },
  { titulo: "Fundo", texto: "A logo aparece sobre fundo claro: use a versão escura/colorida." },
  { titulo: "Recorte", texto: "Sem margens vazias em volta; a logo é reduzida para caber na altura." },
];

export function MarcaTab() {
  const { espacoId, espacoNome } = useEspaco();
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    createClient()
      .from("espacos")
      .select("logo_url")
      .eq("id", espacoId)
      .maybeSingle()
      .then(({ data }) => {
        setLogoUrl(data?.logo_url ?? null);
        setCarregando(false);
      });
  }, [espacoId]);

  async function enviar(file: File) {
    setErro(null);
    setSalvo(false);
    const invalida = await validarLogo(file);
    if (invalida) return setErro(invalida);
    setOcupado(true);
    try {
      setLogoUrl(await trocarLogo(file, espacoId, logoUrl));
      setSalvo(true);
    } catch (e) {
      setErro(`Não foi possível enviar a logo. ${e instanceof Error ? e.message : ""}`);
    } finally {
      setOcupado(false);
    }
  }

  async function remover() {
    if (!logoUrl) return;
    setErro(null);
    setSalvo(false);
    setOcupado(true);
    try {
      await removerLogo(logoUrl);
      setLogoUrl(null);
    } catch (e) {
      setErro(`Não foi possível remover a logo. ${e instanceof Error ? e.message : ""}`);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Logomarca do espaço</CardTitle>
        <CardDescription>
          Seus clientes veem a sua marca no topo da tela, com o selo discreto
          “powered by The Frame”. Sem logo, aparece o nome do espaço.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Prévia na tela do cliente
          </p>
          <div className="overflow-hidden rounded-lg border">
            <div className="flex h-16 items-center justify-between border-b bg-background px-4">
              {carregando ? (
                <span className="h-8 w-32 animate-pulse rounded bg-muted" />
              ) : (
                <MarcaEspaco nome={espacoNome} logoUrl={logoUrl} />
              )}
              <span className="size-9 shrink-0 rounded-full bg-accent" aria-hidden />
            </div>
            <div className="h-10 bg-muted/40" aria-hidden />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={ocupado || carregando} onClick={() => inputRef.current?.click()}>
            {ocupado ? <Loader2 className="size-4 animate-spin" /> : <ImageUp className="size-4" />}
            {logoUrl ? "Trocar logo" : "Enviar logo"}
          </Button>
          {logoUrl && (
            <Button variant="outline" disabled={ocupado} onClick={remover}>
              <Trash2 className="size-4" />
              Remover
            </Button>
          )}
          {salvo && (
            <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <CheckCircle2 className="size-4 text-emerald-600" />
              Logo atualizada. Seus clientes já veem a nova marca.
            </span>
          )}
          <input
            ref={inputRef}
            type="file"
            accept={LOGO.tipos.join(",")}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) enviar(file);
            }}
          />
        </div>
        {erro && <p className="text-sm text-destructive">{erro}</p>}

        <div className="rounded-lg border bg-muted/30 p-4">
          <p className="text-sm font-medium">Padrão da logomarca</p>
          <dl className="mt-3 grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
            {REGRAS.map((r) => (
              <div key={r.titulo}>
                <dt className="text-xs font-medium text-muted-foreground">{r.titulo}</dt>
                <dd>{r.texto}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            Exibição: até {LOGO.exibicao.altura} px de altura e {LOGO.exibicao.largura} px de
            largura no computador (menor no celular). O selo “powered by The Frame”
            acompanha a logo e não pode ser removido.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
