import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CalendarClock,
  CreditCard,
  LayoutGrid,
  Search,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { redirecionaSeLogado } from "@/lib/redireciona-logado";

const passos = [
  {
    icon: Search,
    titulo: "Encontre a sala certa",
    texto:
      "Veja as salas do espaço, a capacidade, o preço por hora e os horários livres de cada uma.",
  },
  {
    icon: CalendarClock,
    titulo: "Escolha o horário",
    texto:
      "Reserve só as horas de que precisa, no dia que quiser. A agenda mostra o que está ocupado.",
  },
  {
    icon: CreditCard,
    titulo: "Pague e pronto",
    texto:
      "Pix ou cartão na hora. A reserva fica confirmada assim que o pagamento é aprovado.",
  },
];

const recursos = [
  {
    icon: LayoutGrid,
    titulo: "Salas e agenda por sala",
    texto:
      "Cadastre quantas salas tiver, com capacidade, preço e horários de funcionamento próprios.",
  },
  {
    icon: CalendarCheck,
    titulo: "Reservas sem conflito",
    texto:
      "Horário reservado some da agenda. Reservas não pagas expiram sozinhas e liberam a sala.",
  },
  {
    icon: CreditCard,
    titulo: "Receba direto",
    texto:
      "O pagamento da reserva cai na carteira do espaço, sem você correr atrás de cobrança.",
  },
  {
    icon: ShieldCheck,
    titulo: "Política de cancelamento",
    texto:
      "Defina prazo para cancelar e reagendar. O estorno segue a regra que você configurou.",
  },
];

export default async function Home() {
  await redirecionaSeLogado();
  return (
    <div className="overflow-hidden">
      {/* Hero */}
      <section className="border-b">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 pb-16 pt-16 sm:px-6 sm:pt-24 lg:grid-cols-[1.4fr_1fr] lg:items-end">
          <div>
            <p className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">
              <span className="size-2 bg-brand" />
              Salas por hora · Coworking
            </p>
            <h1 className="mt-6 text-balance text-5xl font-semibold leading-[0.98] sm:text-7xl">
              Reserve a sala certa, na hora certa.
            </h1>
            <p className="mt-6 max-w-xl text-balance text-base text-muted-foreground sm:text-lg">
              O The Frame conecta quem precisa de uma sala por algumas horas a
              quem tem espaço disponível. Agenda, reserva e pagamento no mesmo
              lugar.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button size="lg" render={<Link href="/cadastro/cliente" />}>
                Quero reservar uma sala
                <ArrowRight data-icon="inline-end" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                render={<Link href="/cadastro/anfitriao" />}
              >
                <Building2 data-icon="inline-start" />
                Tenho um espaço
              </Button>
            </div>
          </div>

          {/* Amostra de agenda: mostra o produto em vez de uma ilustração */}
          <div aria-hidden className="border bg-card font-mono text-xs">
            <div className="flex items-center justify-between border-b px-4 py-2.5 text-muted-foreground">
              <span>SALA AURORA</span>
              <span>QUA 10</span>
            </div>
            {[
              ["09:00", "livre"],
              ["10:00", "reservado"],
              ["11:00", "reservado"],
              ["12:00", "livre"],
              ["13:00", "sua reserva"],
              ["14:00", "livre"],
            ].map(([h, st]) => (
              <div
                key={h}
                className="flex items-center gap-4 border-b px-4 py-2.5 last:border-b-0"
              >
                <span className="w-12 text-muted-foreground">{h}</span>
                <span
                  className={
                    st === "sua reserva"
                      ? "flex-1 bg-brand px-2 py-1 font-semibold text-brand-foreground"
                      : st === "reservado"
                        ? "flex-1 bg-muted px-2 py-1 text-muted-foreground line-through"
                        : "flex-1 border border-dashed px-2 py-1"
                  }
                >
                  {st}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Dois públicos */}
      <section className="border-b">
        <div className="mx-auto grid max-w-6xl md:grid-cols-2">
          <div className="border-b p-8 sm:p-10 md:border-b-0 md:border-r">
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
              01 · Clientes
            </p>
            <h2 className="mt-4 text-2xl font-semibold sm:text-3xl">
              Para quem precisa de uma sala
            </h2>
            <p className="mt-3 max-w-md text-sm text-muted-foreground">
              Profissionais, equipes e freelancers que querem um lugar pronto,
              sem contrato longo: pague só pelas horas que usar.
            </p>
            <Button
              variant="outline"
              className="mt-6"
              render={<Link href="/cadastro/cliente" />}
            >
              Criar conta de cliente
              <ArrowRight data-icon="inline-end" />
            </Button>
          </div>
          <div className="bg-primary p-8 text-primary-foreground sm:p-10">
            <p className="font-mono text-xs uppercase tracking-widest text-primary-foreground/60">
              02 · Anfitriões
            </p>
            <h2 className="mt-4 text-2xl font-semibold sm:text-3xl">
              Para quem tem espaço
            </h2>
            <p className="mt-3 max-w-md text-sm text-primary-foreground/70">
              Cadastre suas salas, defina horários e preços e deixe tudo
              disponível para reserva online, já com pagamento.
            </p>
            <Button
              className="mt-6 bg-brand text-brand-foreground hover:bg-brand/90"
              render={<Link href="/cadastro/anfitriao" />}
            >
              Cadastrar meu espaço
              <ArrowRight data-icon="inline-end" />
            </Button>
          </div>
        </div>
      </section>

      {/* Como funciona */}
      <section className="border-b">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-3xl font-semibold sm:text-4xl">Como funciona</h2>
          <ol className="mt-10 grid border-l border-t md:grid-cols-3">
            {passos.map((p, i) => (
              <li key={p.titulo} className="border-b border-r p-6">
                <div className="flex items-center justify-between">
                  <p.icon className="size-5" />
                  <span className="font-mono text-xs text-muted-foreground">
                    0{i + 1}
                  </span>
                </div>
                <h3 className="mt-8 font-semibold">{p.titulo}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{p.texto}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Para anfitriões */}
      <section className="border-b bg-muted/40">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="max-w-xl text-3xl font-semibold sm:text-4xl">
            Tudo que o seu espaço precisa para receber reservas
          </h2>
          <div className="mt-10 grid border-l border-t bg-card sm:grid-cols-2 lg:grid-cols-4">
            {recursos.map((r) => (
              <div key={r.titulo} className="border-b border-r p-6">
                <r.icon className="size-5" />
                <h3 className="mt-8 font-semibold">{r.titulo}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {r.texto}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
          <div>
            <h2 className="text-balance text-3xl font-semibold sm:text-5xl">
              Comece em poucos minutos.
            </h2>
            <p className="mt-3 text-muted-foreground">
              Crie sua conta gratuitamente e escolha como quer usar o The
              Frame.
            </p>
          </div>
          <div className="flex gap-3">
            <Button size="lg" render={<Link href="/cadastro" />}>
              Criar conta
            </Button>
            <Button size="lg" variant="ghost" render={<Link href="/login" />}>
              Já tenho conta
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 font-mono text-xs text-muted-foreground sm:flex-row sm:px-6">
          <span>© {new Date().getFullYear()} The Frame</span>
          <span>Salas por hora, sem complicação.</span>
        </div>
      </footer>
    </div>
  );
}
