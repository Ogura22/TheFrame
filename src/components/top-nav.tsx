"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, UserRound } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { MarcaEspaco } from "@/components/marca-espaco";

const labelTipo: Record<string, string> = {
  super_admin: "Super Admin",
  anfitriao: "Anfitrião do espaço",
  recepcao: "Recepção",
  cliente: "Cliente",
};

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return (partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "");
}

export function TopNav() {
  const pathname = usePathname();
  const [nome, setNome] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [tipo, setTipo] = useState<string | null>(null);
  const [perfilOpen, setPerfilOpen] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [carregado, setCarregado] = useState(false);
  const [marca, setMarca] = useState<{ nome: string; logo_url: string | null } | null>(null);

  useEffect(() => {
    let ativo = true;
    const supabase = createClient();

    async function carregarUsuario() {
      const { data } = await supabase.auth.getUser();
      if (!ativo) return;

      if (!data.user) {
        setEmail(null);
        setNome(null);
        setTipo(null);
        setMarca(null);
        setCarregado(true);
        return;
      }

      setEmail(data.user.email ?? null);

      const { data: perfil } = await supabase
        .from("perfis")
        .select("nome, tipo, espaco_id")
        .eq("id", data.user.id)
        .single();

      // White label: o cliente vê a marca do espaço dele.
      let marcaDoEspaco: { nome: string; logo_url: string | null } | null = null;
      if (perfil?.tipo === "cliente" && perfil.espaco_id) {
        const { data: espaco } = await supabase
          .from("espacos")
          .select("nome, logo_url")
          .eq("id", perfil.espaco_id)
          .maybeSingle();
        marcaDoEspaco = espaco ?? null;
      }

      if (!ativo) return;
      setNome(perfil?.nome ?? data.user.email ?? null);
      setTipo(perfil?.tipo ?? null);
      setMarca(marcaDoEspaco);
      setCarregado(true);
    }

    carregarUsuario();

    // Reage a qualquer troca de sessão (login, logout, token renovado) —
    // sem isso, trocar de usuário sem dar reload deixava os dados antigos
    // visíveis no menu.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      carregarUsuario();
    });

    return () => {
      ativo = false;
      subscription.unsubscribe();
    };
  }, []);

  async function sair() {
    setSaindo(true);
    const supabase = createClient();
    await supabase.auth.signOut();

    // Mantém o modal com "Saindo..." por 2s antes de fechar e redirecionar,
    // para dar um feedback visual claro de que a ação está acontecendo.
    setTimeout(() => {
      setPerfilOpen(false);
      window.location.href = "/login";
    }, 2000);
  }

  // O painel do anfitrião tem o próprio menu (lateral / barra inferior). Só
  // anfitrião e recepção chegam a /espaco (o layout redireciona os demais).
  if (pathname?.startsWith("/espaco")) return null;

  return (
    <header className="sticky top-0 z-20 border-b border-border/60 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        {!carregado ? (
          // Evita piscar a marca The Frame antes de saber se é um cliente.
          <span className="h-8 w-32" aria-hidden />
        ) : marca ? (
          <Link href="/" className="min-w-0">
            <MarcaEspaco nome={marca.nome} logoUrl={marca.logo_url} />
          </Link>
        ) : (
          <Link href="/" className="group flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-xl bg-primary text-[11px] font-bold tracking-tight text-primary-foreground shadow-sm shadow-primary/30 transition-transform group-hover:-rotate-3">
              TF
            </span>
            <span className="text-base font-semibold tracking-tight">
              The Frame
            </span>
          </Link>
        )}

        {nome ? (
          <button
            type="button"
            onClick={() => setPerfilOpen(true)}
            className="rounded-full ring-offset-background transition-shadow hover:ring-2 hover:ring-primary/30 hover:ring-offset-2"
            aria-label="Abrir minha conta"
          >
            <Avatar className="size-9 cursor-pointer">
              <AvatarFallback className="bg-accent text-xs font-semibold text-accent-foreground">
                {iniciais(nome)}
              </AvatarFallback>
            </Avatar>
          </button>
        ) : (
          carregado && (
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                render={<Link href="/login" />}
              >
                Entrar
              </Button>
              <Button size="sm" render={<Link href="/cadastro" />}>
                Criar conta
              </Button>
            </div>
          )
        )}
      </div>

      <Dialog open={perfilOpen} onOpenChange={setPerfilOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Minha conta</DialogTitle>
            <DialogDescription>
              Dados de acesso ao The Frame.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-3">
            <Avatar className="size-12">
              <AvatarFallback className="bg-secondary text-sm font-medium">
                {nome ? iniciais(nome) : ""}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate font-medium">{nome}</p>
              <p className="truncate text-sm text-muted-foreground">
                {email}
              </p>
            </div>
          </div>

          {tipo && (
            <Badge variant="secondary" className="w-fit">
              {labelTipo[tipo] ?? tipo}
            </Badge>
          )}

          {tipo === "cliente" && (
            <Button
              variant="outline"
              className="mt-2 w-full"
              render={<Link href="/cliente/perfil" onClick={() => setPerfilOpen(false)} />}
            >
              <UserRound className="size-4" />
              Meu perfil
            </Button>
          )}

          <Button
            variant="outline"
            className="w-full"
            disabled={saindo}
            onClick={sair}
          >
            <LogOut className="size-4" />
            {saindo ? "Saindo..." : "Sair"}
          </Button>
        </DialogContent>
      </Dialog>
    </header>
  );
}
