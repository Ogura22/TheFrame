import Link from "next/link";
import { ArrowRight, Building2, CalendarCheck } from "lucide-react";
import { AuthShell, LinkDestaque } from "@/components/auth-shell";

const perfis = [
  {
    href: "/cadastro/cliente",
    icon: CalendarCheck,
    titulo: "Quero reservar salas",
    texto: "Encontre um espaço, escolha o horário e pague pela reserva.",
    cta: "Criar conta de cliente",
  },
  {
    href: "/cadastro/anfitriao",
    icon: Building2,
    titulo: "Tenho um espaço",
    texto:
      "Cadastre suas salas e horários e receba reservas com pagamento online.",
    cta: "Cadastrar meu espaço",
  },
];

export default function CadastroPage() {
  return (
    <AuthShell
      titulo="Como você quer usar o The Frame?"
      subtitulo="Escolha o tipo de conta. Você pode ajustar o resto depois."
      largo
      rodape={
        <>
          Já tem conta? <LinkDestaque href="/login">Entrar</LinkDestaque>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {perfis.map((p) => (
          <Link
            key={p.href}
            href={p.href}
            className="group flex flex-col border bg-card p-6 transition-colors hover:border-foreground"
          >
            <span className="flex size-11 items-center justify-center border">
              <p.icon className="size-5" />
            </span>
            <h2 className="mt-5 font-semibold tracking-tight">{p.titulo}</h2>
            <p className="mt-1.5 flex-1 text-sm text-muted-foreground">
              {p.texto}
            </p>
            <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium">
              {p.cta}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </div>
    </AuthShell>
  );
}
