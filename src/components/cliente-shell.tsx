"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BadgeCheck, CalendarCheck, CalendarPlus, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { CartProvider } from "@/lib/cart-context";
import { ReservationProvider } from "@/lib/reservation-context";
import { EspacoProvider } from "@/lib/espaco-context";

const links = [
  { href: "/cliente", label: "Reservar", icon: CalendarPlus },
  { href: "/cliente/reservas", label: "Minhas Reservas", icon: CalendarCheck },
  { href: "/cliente/itens", label: "Itens", icon: ShoppingBag },
  { href: "/cliente/planos", label: "Planos", icon: BadgeCheck },
];

export function ClienteShell({
  espacoId,
  espacoNome,
  children,
}: {
  espacoId: string;
  espacoNome: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <EspacoProvider espacoId={espacoId} espacoNome={espacoNome}>
      <ReservationProvider>
        <CartProvider>
          <div>
            <div className="border-b bg-background/60 backdrop-blur">
              <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2 sm:px-6">
                {links.map((l) => {
                  const active =
                    l.href === "/cliente"
                      ? pathname === "/cliente"
                      : pathname?.startsWith(l.href);
                  const Icon = l.icon;
                  return (
                    <Link
                      key={l.href}
                      href={l.href}
                      className={cn(
                        "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-accent text-accent-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      <Icon className="size-4" />
                      {l.label}
                    </Link>
                  );
                })}
              </div>
            </div>
            {children}
          </div>
        </CartProvider>
      </ReservationProvider>
    </EspacoProvider>
  );
}
