"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  CalendarDays,
  Check,
  DoorOpen,
  FileText,
  Layers,
  Link2,
  LogOut,
  MoreHorizontal,
  Package,
  Palette,
  ShieldCheck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";

export type SecaoPainel =
  | "agenda"
  | "salas"
  | "clientes"
  | "estoque"
  | "planos"
  | "politica"
  | "contrato"
  | "financeiro"
  | "notificacoes"
  | "marca";

type Item = { id: SecaoPainel; nome: string; icone: LucideIcon };

const GRUPOS: { nome: string; itens: Item[] }[] = [
  {
    nome: "Operação",
    itens: [
      { id: "agenda", nome: "Agenda", icone: CalendarDays },
      { id: "salas", nome: "Salas", icone: DoorOpen },
      { id: "clientes", nome: "Clientes", icone: Users },
      { id: "estoque", nome: "Estoque", icone: Package },
    ],
  },
  {
    nome: "Regras",
    itens: [
      { id: "planos", nome: "Planos", icone: Layers },
      { id: "politica", nome: "Política", icone: ShieldCheck },
      { id: "contrato", nome: "Contrato", icone: FileText },
    ],
  },
  {
    nome: "Gestão",
    itens: [
      { id: "financeiro", nome: "Financeiro", icone: Wallet },
      { id: "notificacoes", nome: "Notificações", icone: Bell },
      { id: "marca", nome: "Marca", icone: Palette },
    ],
  },
];

const TODOS = GRUPOS.flatMap((g) => g.itens);
const NA_BARRA: SecaoPainel[] = ["agenda", "salas", "clientes", "financeiro"];
const NO_MAIS = TODOS.filter((i) => !NA_BARRA.includes(i.id));

export const NOMES_SECAO = Object.fromEntries(TODOS.map((i) => [i.id, i.nome])) as Record<
  SecaoPainel,
  string
>;

function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? "")).toUpperCase();
}

function useUsuario() {
  const [nome, setNome] = useState<string | null>(null);
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: p } = await supabase
        .from("perfis")
        .select("nome")
        .eq("id", data.user.id)
        .maybeSingle();
      setNome(p?.nome ?? data.user.email ?? null);
    });
  }, []);
  return nome;
}

async function sair() {
  await createClient().auth.signOut();
  window.location.assign("/login");
}

/** Botão de sair para telas do anfitrião sem o menu (ex.: cadastro em análise). */
export function BotaoSair() {
  return (
    <button
      onClick={sair}
      className="inline-flex h-10 items-center gap-2 rounded-md border px-4 text-sm font-medium hover:bg-muted"
    >
      <LogOut className="size-4" />
      Sair
    </button>
  );
}

function useCopiarLink(espacoId: string) {
  const [copiado, setCopiado] = useState(false);
  async function copiar() {
    const url = `${window.location.origin}/cadastro/cliente?espaco=${espacoId}`;
    await navigator.clipboard?.writeText(url).catch(() => null);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }
  return { copiado, copiar };
}

/**
 * Navegação do painel do anfitrião.
 * Computador: barra de ícones à esquerda (72 px) que abre por cima do
 * conteúdo ao passar o mouse. Celular: topo com sino + barra inferior com as
 * 4 seções mais usadas e "Mais" para o resto.
 */
export function PainelNav({
  secao,
  onSecao,
  naoLidas,
  espacoId,
  espacoNome,
}: {
  secao: SecaoPainel;
  onSecao: (s: SecaoPainel) => void;
  naoLidas: number;
  espacoId: string;
  espacoNome: string;
}) {
  const nome = useUsuario();
  const [aberto, setAberto] = useState(false);
  const [maisAberto, setMaisAberto] = useState(false);
  const { copiado, copiar } = useCopiarLink(espacoId);

  function ir(s: SecaoPainel) {
    onSecao(s);
    setMaisAberto(false);
    setAberto(false);
    window.scrollTo({ top: 0 });
  }

  const rotulo = cn(
    "min-w-0 truncate whitespace-nowrap transition-opacity duration-150",
    aberto ? "opacity-100" : "pointer-events-none opacity-0"
  );

  return (
    <>
      {/* ---------- Computador ---------- */}
      <aside
        aria-label="Menu do painel"
        onMouseEnter={() => setAberto(true)}
        onMouseLeave={() => setAberto(false)}
        onFocus={() => setAberto(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setAberto(false);
        }}
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden flex-col overflow-hidden border-r bg-card transition-[width,box-shadow] duration-200 md:flex",
          aberto ? "w-[248px] shadow-[12px_0_32px_rgba(0,0,0,0.08)]" : "w-[72px]"
        )}
      >
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b px-[18px]">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-foreground text-[11px] font-bold text-background">
            TF
          </span>
          <div className={rotulo}>
            <p className="truncate text-sm font-semibold">{espacoNome}</p>
            <p className="text-[11px] text-muted-foreground">Painel do anfitrião</p>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden p-3 [scrollbar-width:none]">
          {GRUPOS.map((g, gi) => (
            <div key={g.nome} className="flex flex-col gap-0.5">
              {aberto ? (
                <p
                  className={cn(
                    "whitespace-nowrap px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground",
                    gi ? "pt-3.5" : "pt-1"
                  )}
                >
                  {g.nome}
                </p>
              ) : (
                gi > 0 && <span className="mx-2 my-3 h-px bg-border" />
              )}
              {g.itens.map((it) => {
                const ativo = secao === it.id;
                const Icone = it.icone;
                const notif = it.id === "notificacoes" && naoLidas > 0;
                return (
                  <button
                    key={it.id}
                    onClick={() => ir(it.id)}
                    aria-label={it.nome}
                    aria-current={ativo ? "page" : undefined}
                    title={aberto ? undefined : it.nome}
                    className={cn(
                      "flex h-11 shrink-0 items-center gap-3 rounded-md px-2.5 text-left text-sm transition-colors",
                      ativo
                        ? "bg-foreground font-semibold text-background"
                        : "font-medium text-foreground/75 hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <span className="relative flex size-6 shrink-0 items-center justify-center">
                      <Icone className="size-5" strokeWidth={1.8} />
                      {notif && !aberto && (
                        <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-card bg-brand" />
                      )}
                    </span>
                    <span className={cn(rotulo, "flex-1")}>{it.nome}</span>
                    {notif && aberto && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-brand-foreground">
                        {naoLidas}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="flex shrink-0 flex-col gap-0.5 border-t p-3">
          <button
            onClick={copiar}
            aria-label="Copiar link de cadastro para clientes"
            title={aberto ? undefined : "Copiar link de cadastro"}
            className="flex h-11 items-center gap-3 rounded-md px-2.5 text-left text-sm font-medium text-foreground/75 hover:bg-muted hover:text-foreground"
          >
            <span className="flex size-6 shrink-0 items-center justify-center">
              {copiado ? <Check className="size-5 text-emerald-600" /> : <Link2 className="size-5" strokeWidth={1.8} />}
            </span>
            <span className={rotulo}>{copiado ? "Link copiado" : "Copiar link de cadastro"}</span>
          </button>
          <div className="flex items-center gap-3 px-2.5 py-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold">
              {nome ? iniciais(nome) : ""}
            </span>
            <div className={cn(rotulo, "flex-1")}>
              <p className="truncate text-[13px] font-medium">{nome}</p>
              <button onClick={sair} className="text-[11px] text-muted-foreground hover:text-foreground">
                Sair
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* ---------- Celular: topo ---------- */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-card pl-4 pr-2 md:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded bg-foreground text-[10px] font-bold text-background">
            TF
          </span>
          <span className="truncate text-sm font-semibold">{espacoNome}</span>
        </div>
        <button
          onClick={() => ir("notificacoes")}
          aria-label={naoLidas ? `Notificações (${naoLidas} novas)` : "Notificações"}
          className="relative flex size-11 items-center justify-center"
        >
          <Bell className="size-[22px]" strokeWidth={1.8} />
          {naoLidas > 0 && (
            <span className="absolute right-2 top-2 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-card bg-brand px-1 text-[10px] font-bold text-brand-foreground">
              {naoLidas}
            </span>
          )}
        </button>
      </header>

      {/* ---------- Celular: barra inferior ---------- */}
      <nav
        aria-label="Seções do painel"
        className="fixed inset-x-0 bottom-0 z-40 grid h-[68px] grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {[...TODOS.filter((i) => NA_BARRA.includes(i.id)), { id: "mais" as const, nome: "Mais", icone: MoreHorizontal }].map(
          (it) => {
            const ehMais = it.id === "mais";
            const ativo = ehMais ? maisAberto || !NA_BARRA.includes(secao) : secao === it.id && !maisAberto;
            const Icone = it.icone;
            return (
              <button
                key={it.id}
                onClick={() => (ehMais ? setMaisAberto((v) => !v) : ir(it.id as SecaoPainel))}
                aria-current={ativo ? "page" : undefined}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-1 text-[11px]",
                  ativo ? "font-semibold text-foreground" : "font-medium text-muted-foreground"
                )}
              >
                {ativo && <span className="absolute inset-x-[30%] top-0 h-0.5 bg-brand" />}
                <Icone className="size-[22px]" strokeWidth={1.8} />
                {it.nome}
              </button>
            );
          }
        )}
      </nav>

      {/* ---------- Celular: folha "Mais" ---------- */}
      {maisAberto && (
        <div className="fixed inset-x-0 bottom-[68px] top-0 z-40 bg-black/45 md:hidden">
          <button
            aria-label="Fechar menu"
            onClick={() => setMaisAberto(false)}
            className="absolute inset-0 size-full"
          />
          <div
            role="dialog"
            aria-label="Mais seções"
            className="absolute inset-x-0 bottom-0 flex flex-col gap-3.5 rounded-t-2xl bg-card px-4 pb-4 pt-2.5"
          >
            <span className="mx-auto h-1 w-10 rounded-full bg-border" />
            <p className="text-[13px] font-semibold text-muted-foreground">Mais seções</p>
            <div className="grid grid-cols-3 gap-2.5">
              {NO_MAIS.map((it) => {
                const Icone = it.icone;
                const notif = it.id === "notificacoes" && naoLidas > 0;
                return (
                  <button
                    key={it.id}
                    onClick={() => ir(it.id)}
                    className={cn(
                      "relative flex h-[84px] flex-col items-center justify-center gap-2 rounded-xl border text-[13px] font-medium",
                      secao === it.id ? "border-foreground bg-foreground text-background" : "bg-muted/40"
                    )}
                  >
                    <Icone className="size-[22px]" strokeWidth={1.8} />
                    {it.nome}
                    {notif && (
                      <span className="absolute right-2.5 top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-brand-foreground">
                        {naoLidas}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <button
              onClick={copiar}
              className="flex h-12 items-center gap-2.5 rounded-lg border px-3.5 text-sm font-medium"
            >
              {copiado ? <Check className="size-5 text-emerald-600" /> : <Link2 className="size-5" strokeWidth={1.8} />}
              {copiado ? "Link copiado" : "Copiar link de cadastro para clientes"}
            </button>
            <button
              onClick={sair}
              className="flex h-12 items-center gap-2.5 rounded-lg px-3.5 text-sm font-medium text-muted-foreground"
            >
              <LogOut className="size-5" strokeWidth={1.8} />
              Sair{nome ? ` (${nome})` : ""}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
