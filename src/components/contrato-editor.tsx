"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Eye, Loader2, Pencil, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import {
  LOCATARIO_EXEMPLO,
  MARCADORES,
  MODELO_PADRAO,
  pendenciasDoModelo,
  preencherContrato,
  type DadosEspacoContrato,
} from "@/lib/contrato";

interface Versao {
  versao: number;
  texto_modelo: string;
  created_at: string;
}

/**
 * Editor do contrato de locação do espaço. Cada publicação cria uma versão
 * nova (as antigas ficam guardadas, pois os aceites apontam para elas) e os
 * clientes aceitam a versão nova na próxima reserva.
 */
export function ContratoEditor({ espacoId }: { espacoId: string }) {
  const [vigente, setVigente] = useState<Versao | null>(null);
  const [espaco, setEspaco] = useState<DadosEspacoContrato | null>(null);
  const [texto, setTexto] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [modo, setModo] = useState<"editar" | "previa">("editar");
  const [confirmar, setConfirmar] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      supabase
        .from("contratos")
        .select("versao, texto_modelo, created_at")
        .eq("espaco_id", espacoId)
        .not("texto_modelo", "is", null)
        .order("versao", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from("espacos").select("nome, documento, endereco, cidade").eq("id", espacoId).single(),
    ]).then(([contrato, esp]) => {
      const v = (contrato.data as Versao | null) ?? null;
      setVigente(v);
      setTexto(v?.texto_modelo ?? MODELO_PADRAO);
      setEspaco((esp.data as DadosEspacoContrato | null) ?? { nome: "", endereco: null, cidade: null });
      setCarregando(false);
    });
  }, [espacoId]);

  const pendencias = pendenciasDoModelo(texto);
  const textoEmUso = vigente?.texto_modelo ?? MODELO_PADRAO;
  const alterado = texto.trim() !== textoEmUso.trim();

  function inserirMarcador(chave: string) {
    const area = areaRef.current;
    const marcador = `{{${chave}}}`;
    if (!area) return setTexto((t) => t + marcador);
    const { selectionStart: ini, selectionEnd: fim } = area;
    setTexto((t) => t.slice(0, ini) + marcador + t.slice(fim));
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(ini + marcador.length, ini + marcador.length);
    });
  }

  function irParaPendencia(trecho: string) {
    const area = areaRef.current;
    const i = texto.indexOf(trecho);
    if (!area || i < 0) return;
    setModo("editar");
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(i, i + trecho.length);
    });
  }

  async function publicar() {
    setPublicando(true);
    setMensagem(null);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const novaVersao = (vigente?.versao ?? 0) + 1;
    const { data, error } = await supabase
      .from("contratos")
      .insert({
        espaco_id: espacoId,
        versao: novaVersao,
        texto_modelo: texto.trim(),
        publicado_por: user?.id ?? null,
      })
      .select("versao, texto_modelo, created_at")
      .single();
    setPublicando(false);
    setConfirmar(false);
    if (error || !data) {
      setMensagem({
        tipo: "erro",
        texto:
          error?.code === "23505"
            ? "Outra pessoa publicou uma versão agora há pouco. Recarregue a página."
            : `Não foi possível publicar: ${error?.message ?? "erro desconhecido"}`,
      });
      return;
    }
    setVigente(data as Versao);
    setMensagem({ tipo: "ok", texto: `Versão ${novaVersao} publicada.` });
  }

  if (carregando) {
    return (
      <Card>
        <CardContent className="flex justify-center py-10">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          Contrato de locação
          {vigente ? (
            <Badge variant="secondary">
              Versão {vigente.versao} · publicada em{" "}
              {new Date(vigente.created_at).toLocaleDateString("pt-BR")}
            </Badge>
          ) : (
            <Badge variant="secondary">Versão 1 · modelo padrão da plataforma</Badge>
          )}
        </CardTitle>
        <CardDescription>
          O cliente aceita o contrato na primeira reserva (e de novo a cada versão nova), com os
          dados dele e os do espaço preenchidos automaticamente. Em toda reserva ele aceita também
          o Anexo de Uso Eventual, gerado com sala, data, horário e valores. Para mudar o texto,
          edite e publique uma versão nova.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border p-0.5">
            <Button
              size="sm"
              variant={modo === "editar" ? "secondary" : "ghost"}
              onClick={() => setModo("editar")}
            >
              <Pencil className="size-3.5" />
              Editar
            </Button>
            <Button
              size="sm"
              variant={modo === "previa" ? "secondary" : "ghost"}
              onClick={() => setModo("previa")}
            >
              <Eye className="size-3.5" />
              Prévia
            </Button>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setTexto(MODELO_PADRAO)}
            disabled={texto === MODELO_PADRAO}
          >
            <RotateCcw className="size-3.5" />
            Restaurar modelo padrão
          </Button>
        </div>

        {modo === "editar" ? (
          <>
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">
                Campos preenchidos automaticamente com os dados de cada cliente (clique para
                inserir no cursor):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {MARCADORES.map((m) => (
                  <button
                    key={m.chave}
                    type="button"
                    title={`{{${m.chave}}}`}
                    onClick={() => inserirMarcador(m.chave)}
                    className="rounded-full border bg-muted/40 px-2 py-0.5 text-[11px] hover:bg-muted"
                  >
                    {m.descricao}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              ref={areaRef}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              spellCheck
              className="h-[60vh] w-full resize-y rounded-md border bg-background p-3 font-mono text-xs leading-relaxed"
            />
          </>
        ) : (
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">
              Prévia com um cliente fictício. Cada cliente verá os próprios dados.
            </p>
            <pre className="h-[60vh] overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-3 font-sans text-xs leading-relaxed">
              {preencherContrato(texto, LOCATARIO_EXEMPLO, espaco!)}
            </pre>
          </div>
        )}

        {pendencias.length > 0 && (
          <div className="space-y-1.5 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="size-3.5" />
              {pendencias.length === 1
                ? "Falta preencher 1 trecho antes de publicar:"
                : `Faltam preencher ${pendencias.length} trechos antes de publicar:`}
            </p>
            <ul className="space-y-0.5">
              {pendencias.map((p, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => irParaPendencia(p)}
                    className="text-left underline-offset-2 hover:underline"
                  >
                    {p}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {mensagem && (
          <p
            className={`text-sm ${mensagem.tipo === "ok" ? "text-emerald-600" : "text-destructive"}`}
          >
            {mensagem.texto}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          {alterado && (
            <Button variant="ghost" onClick={() => setTexto(textoEmUso)}>
              Descartar alterações
            </Button>
          )}
          <Button
            disabled={!alterado || pendencias.length > 0 || !texto.trim()}
            onClick={() => setConfirmar(true)}
          >
            Publicar versão {(vigente?.versao ?? 0) + 1}
          </Button>
        </div>
      </CardContent>

      <Dialog open={confirmar} onOpenChange={setConfirmar}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Publicar a versão {(vigente?.versao ?? 0) + 1}?
            </DialogTitle>
            <DialogDescription>
              A partir de agora, cada cliente precisará ler e aceitar a versão nova na próxima
              reserva. Os aceites das versões anteriores continuam guardados.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmar(false)}>
              Voltar
            </Button>
            <Button disabled={publicando} onClick={publicar}>
              {publicando && <Loader2 className="size-4 animate-spin" />}
              Publicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
