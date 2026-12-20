"use client";

import { useEffect, useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { cpfValido, formatarCpf, somenteDigitosCpf } from "@/lib/cpf";
import {
  ESTADOS_CIVIS,
  MODELO_PADRAO,
  camposContratoFaltando,
  formatarCep,
  gerarAnexo,
  preencherContrato,
  type DadosAnexo,
  type DadosEspacoContrato,
  type DadosLocatario,
} from "@/lib/contrato";

export type AnexoDaTela = Omit<
  DadosAnexo,
  "versaoContrato" | "horasCancelamentoGratuito" | "percentualRetido"
>;

interface Carregado {
  /** id nulo: espaço sem versão publicada, vale o modelo padrão (versão 1). */
  contrato: { id: string | null; versao: number; texto_modelo: string };
  locatario: DadosLocatario;
  espaco: DadosEspacoContrato;
  politica: { horas: number; percentual: number };
  jaAceito: boolean;
  userId: string;
}

const CAMPOS_PERFIL =
  "nome, nacionalidade, estado_civil, especialidade, registro_profissional, rg, rg_orgao, cpf, endereco_cobranca, cep, email, celular";

async function carregar(espacoId: string): Promise<Carregado | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [contratoRes, perfilRes, espacoRes, politicaRes] = await Promise.all([
    supabase
      .from("contratos")
      .select("id, versao, texto_modelo")
      .eq("espaco_id", espacoId)
      .not("texto_modelo", "is", null)
      .order("versao", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("perfis").select(CAMPOS_PERFIL).eq("id", user.id).single(),
    supabase.from("espacos").select("nome, documento, endereco, cidade").eq("id", espacoId).single(),
    supabase
      .from("politicas_cancelamento")
      .select("horas_antecedencia_gratuita, percentual_cobrado_fora_prazo")
      .eq("espaco_id", espacoId)
      .maybeSingle(),
  ]);
  if (!perfilRes.data || !espacoRes.data) {
    console.error("Falha ao carregar o contrato:", perfilRes.error ?? espacoRes.error);
    return null;
  }

  const contrato = (contratoRes.data as Carregado["contrato"] | null) ?? {
    id: null,
    versao: 1,
    texto_modelo: MODELO_PADRAO,
  };
  let jaAceito = false;
  if (contrato.id) {
    const { data } = await supabase
      .from("aceites_contrato")
      .select("id")
      .eq("usuario_id", user.id)
      .eq("contrato_id", contrato.id)
      .eq("tipo", "contrato")
      .limit(1)
      .maybeSingle();
    jaAceito = !!data;
  }

  return {
    contrato,
    locatario: perfilRes.data as DadosLocatario,
    espaco: espacoRes.data as DadosEspacoContrato,
    politica: {
      horas: politicaRes.data?.horas_antecedencia_gratuita ?? 48,
      percentual: politicaRes.data?.percentual_cobrado_fora_prazo ?? 100,
    },
    jaAceito,
    userId: user.id,
  };
}

/**
 * Aceite eletrônico antes de pagar: completa os dados que o contrato exige,
 * mostra o contrato preenchido (só na 1ª vez de cada versão) e o Anexo de
 * Uso Eventual desta reserva. Quem registra o aceite é o servidor, com o IP
 * real; aqui o cliente só confirma a versão lida.
 */
export function ContratoAceiteDialog({
  open,
  onOpenChange,
  espacoId,
  anexo,
  onConfirm,
  confirmLabel,
  cpfInformado,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  espacoId: string;
  anexo: AnexoDaTela;
  onConfirm: (contratoVersao: number | null) => void | Promise<void>;
  confirmLabel: string;
  /** CPF digitado no checkout e ainda não salvo (o servidor salva ao reservar). */
  cpfInformado?: string;
}) {
  const [dados, setDados] = useState<Carregado | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [lido, setLido] = useState(false);
  const [aceite, setAceite] = useState(false);
  const [verContrato, setVerContrato] = useState(false);
  const [enviando, setEnviando] = useState(false);

  // Recarrega a cada abertura: o contrato pode ter mudado de versão.
  useEffect(() => {
    if (!open) return;
    let ativo = true;
    carregar(espacoId).then((d) => {
      if (!ativo) return;
      const cpf = cpfInformado?.replace(/\D/g, "");
      setDados(
        d && !d.locatario.cpf && cpf && cpfValido(cpf)
          ? { ...d, locatario: { ...d.locatario, cpf } }
          : d
      );
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [open, espacoId, cpfInformado]);

  function aoAbrirOuFechar(o: boolean) {
    if (o) {
      setCarregando(true);
      setDados(null);
      setLido(false);
      setAceite(false);
      setVerContrato(false);
    }
    onOpenChange(o);
  }

  const faltando = dados?.contrato ? camposContratoFaltando(dados.locatario) : [];
  const textoContrato =
    dados?.contrato && faltando.length === 0
      ? preencherContrato(dados.contrato.texto_modelo, dados.locatario, dados.espaco)
      : "";
  const textoAnexo = dados
    ? gerarAnexo(dados.locatario, dados.espaco, {
        ...anexo,
        versaoContrato: dados.contrato?.versao ?? 0,
        horasCancelamentoGratuito: dados.politica.horas,
        percentualRetido: dados.politica.percentual,
      })
    : "";
  const precisaLer = !!dados?.contrato && !dados.jaAceito;

  async function confirmar() {
    setEnviando(true);
    await onConfirm(dados?.contrato?.versao ?? null);
    setEnviando(false);
  }

  return (
    <Dialog open={open} onOpenChange={aoAbrirOuFechar}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Contrato de locação</DialogTitle>
          <DialogDescription>
            {faltando.length > 0
              ? "Complete seus dados para gerarmos o contrato em seu nome."
              : precisaLer
                ? "Leia o contrato e o anexo desta reserva até o fim para liberar o aceite."
                : "Confira o anexo desta reserva e confirme."}
          </DialogDescription>
        </DialogHeader>

        {(carregando || !dados) && (
          <div className="flex flex-1 items-center justify-center py-10 text-sm text-muted-foreground">
            {carregando ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              "Não foi possível carregar o contrato. Feche e tente de novo."
            )}
          </div>
        )}

        {dados && faltando.length > 0 && (
          <DadosFaltando
            dados={dados}
            onSalvo={(novos) => setDados({ ...dados, locatario: { ...dados.locatario, ...novos } })}
          />
        )}

        {dados && faltando.length === 0 && (
          <>
            <div
              onScroll={(e) => {
                const el = e.currentTarget;
                if (el.scrollTop + el.clientHeight >= el.scrollHeight - 16) setLido(true);
              }}
              className="min-h-0 flex-1 space-y-4 overflow-y-auto rounded-md border bg-muted/30 p-3"
            >
              {dados.contrato && (precisaLer || verContrato) && (
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-foreground/80">
                  {textoContrato}
                </pre>
              )}
              {dados.contrato && !precisaLer && !verContrato && (
                <button
                  type="button"
                  onClick={() => setVerContrato(true)}
                  className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  <FileText className="size-3.5" />
                  Você já aceitou o contrato (versão {dados.contrato.versao}). Ver contrato
                </button>
              )}
              <pre className="whitespace-pre-wrap rounded-md border bg-background p-3 font-sans text-xs leading-relaxed">
                {textoAnexo}
              </pre>
            </div>

            <label
              className={`flex items-start gap-2 text-xs ${
                !precisaLer || lido ? "text-muted-foreground" : "text-muted-foreground/40"
              }`}
            >
              <input
                type="checkbox"
                checked={aceite}
                disabled={precisaLer && !lido}
                onChange={(e) => setAceite(e.target.checked)}
                className="mt-0.5"
              />
              {dados.contrato
                ? precisaLer
                  ? `Li e aceito o contrato de locação (versão ${dados.contrato.versao}) e o anexo de uso desta reserva.`
                  : "Aceito o anexo de uso desta reserva, vinculado ao contrato que já aceitei."
                : "Li e estou de acordo com as condições desta reserva e a política de cancelamento do espaço."}
              {precisaLer && !lido && " (role o texto até o fim para habilitar)"}
            </label>
            {dados.contrato && (
              <p className="text-[11px] text-muted-foreground">
                O aceite é registrado com data, hora e IP e fica disponível em Minhas reservas.
              </p>
            )}

            <DialogFooter>
              <Button disabled={!aceite || enviando} onClick={confirmar}>
                {enviando && <Loader2 className="size-4 animate-spin" />}
                {confirmLabel}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Formulário só com os campos que faltam para o contrato. */
function DadosFaltando({
  dados,
  onSalvo,
}: {
  dados: Carregado;
  onSalvo: (novos: Partial<DadosLocatario>) => void;
}) {
  const faltando = camposContratoFaltando(dados.locatario).map((c) => c.campo);
  const [form, setForm] = useState({
    nacionalidade: dados.locatario.nacionalidade ?? "brasileira",
    estado_civil: dados.locatario.estado_civil ?? "",
    rg: dados.locatario.rg ?? "",
    rg_orgao: dados.locatario.rg_orgao ?? "",
    cpf: dados.locatario.cpf ? formatarCpf(dados.locatario.cpf) : "",
    especialidade: dados.locatario.especialidade ?? "",
    endereco_cobranca: dados.locatario.endereco_cobranca ?? "",
    cep: dados.locatario.cep ? formatarCep(dados.locatario.cep) : "",
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const mostra = (campo: (typeof faltando)[number]) => faltando.includes(campo);

  async function salvar() {
    setErro(null);
    const novos: Partial<DadosLocatario> = {};
    for (const campo of faltando) {
      const valor = form[campo].trim();
      if (!valor) return setErro("Preencha todos os campos.");
      if (campo === "cpf") {
        const cpf = somenteDigitosCpf(valor);
        if (!cpfValido(cpf)) return setErro("CPF inválido. Confira os números.");
        novos.cpf = cpf;
      } else if (campo === "cep") {
        const cep = valor.replace(/\D/g, "");
        if (cep.length !== 8) return setErro("CEP inválido: são 8 números.");
        novos.cep = cep;
      } else {
        novos[campo] = valor;
      }
    }
    setSalvando(true);
    const { error } = await createClient().from("perfis").update(novos).eq("id", dados.userId);
    setSalvando(false);
    if (error) return setErro("Não foi possível salvar seus dados. Tente novamente.");
    onSalvo(novos);
  }

  const campo = (nome: keyof typeof form) => ({
    value: form[nome],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [nome]: e.target.value })),
  });

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
      <div className="grid gap-3 sm:grid-cols-2">
        {mostra("nacionalidade") && (
          <div className="space-y-1.5">
            <Label htmlFor="ct-nacionalidade">Nacionalidade</Label>
            <Input id="ct-nacionalidade" {...campo("nacionalidade")} />
          </div>
        )}
        {mostra("estado_civil") && (
          <div className="space-y-1.5">
            <Label htmlFor="ct-estado-civil">Estado civil</Label>
            <select
              id="ct-estado-civil"
              value={form.estado_civil}
              onChange={(e) => setForm((f) => ({ ...f, estado_civil: e.target.value }))}
              className="h-9 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Selecione</option>
              {ESTADOS_CIVIS.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
          </div>
        )}
        {mostra("rg") && (
          <div className="space-y-1.5">
            <Label htmlFor="ct-rg">RG</Label>
            <Input id="ct-rg" {...campo("rg")} />
          </div>
        )}
        {mostra("rg_orgao") && (
          <div className="space-y-1.5">
            <Label htmlFor="ct-rg-orgao">Órgão expedidor</Label>
            <Input id="ct-rg-orgao" placeholder="Ex: Detran-RJ" {...campo("rg_orgao")} />
          </div>
        )}
        {mostra("cpf") && (
          <div className="space-y-1.5">
            <Label htmlFor="ct-cpf">CPF</Label>
            <Input
              id="ct-cpf"
              inputMode="numeric"
              placeholder="000.000.000-00"
              value={form.cpf}
              onChange={(e) => setForm((f) => ({ ...f, cpf: formatarCpf(e.target.value) }))}
            />
          </div>
        )}
        {mostra("especialidade") && (
          <div className="space-y-1.5">
            <Label htmlFor="ct-profissao">Profissão</Label>
            <Input id="ct-profissao" placeholder="Ex: Biomédica" {...campo("especialidade")} />
          </div>
        )}
        {mostra("cep") && (
          <div className="space-y-1.5">
            <Label htmlFor="ct-cep">CEP</Label>
            <Input
              id="ct-cep"
              inputMode="numeric"
              placeholder="00000-000"
              value={form.cep}
              onChange={(e) => setForm((f) => ({ ...f, cep: formatarCep(e.target.value) }))}
            />
          </div>
        )}
      </div>
      {mostra("endereco_cobranca") && (
        <div className="space-y-1.5">
          <Label htmlFor="ct-endereco">Endereço</Label>
          <Input
            id="ct-endereco"
            placeholder="Rua, número, bairro, cidade - UF"
            {...campo("endereco_cobranca")}
          />
        </div>
      )}
      {erro && <p className="text-sm text-destructive">{erro}</p>}
      <DialogFooter>
        <Button disabled={salvando} onClick={salvar}>
          {salvando && <Loader2 className="size-4 animate-spin" />}
          Salvar e continuar
        </Button>
      </DialogFooter>
    </div>
  );
}
