"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { categoriasItemDb, type CategoriaItemDb } from "@/lib/db-types";
import { formatCurrency } from "@/lib/mock-data";

export interface CatalogItem {
  id: string;
  nome: string;
  categoria: CategoriaItemDb;
  preco: number;
  estoque: number;
  imagem: string;
}

interface ItemsCatalogProps {
  itens: CatalogItem[];
  cart: Record<string, number>;
  onQtyChange: (itemId: string, qty: number) => void;
  compact?: boolean;
}

const categorias: Array<CategoriaItemDb | "todos"> = [
  "todos",
  "material",
  "produto",
  "conveniencia",
];

export function ItemsCatalog({
  itens,
  cart,
  onQtyChange,
  compact = false,
}: ItemsCatalogProps) {
  const [filtro, setFiltro] = useState<CategoriaItemDb | "todos">("todos");

  const filtrados =
    filtro === "todos" ? itens : itens.filter((i) => i.categoria === filtro);

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {categorias.map((c) => (
          <button
            key={c}
            onClick={() => setFiltro(c)}
            className={cn(
              "rounded-md border px-3.5 py-1.5 text-xs font-medium transition-colors",
              filtro === c
                ? "border-primary bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted"
            )}
          >
            {c === "todos" ? "Todos" : categoriasItemDb[c]}
          </button>
        ))}
      </div>

      <div
        className={cn(
          "grid gap-3",
          compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
        )}
      >
        {filtrados.map((item) => {
          const qty = cart[item.id] ?? 0;
          return (
            <div
              key={item.id}
              className="flex flex-col overflow-hidden rounded-2xl border bg-card transition-colors hover:border-foreground/40"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.imagem}
                alt={item.nome}
                className={cn(
                  "w-full bg-muted object-cover",
                  compact ? "h-16" : "aspect-[4/3]"
                )}
              />
              <div className="flex flex-1 flex-col gap-2 p-3">
                <p className="line-clamp-2 text-sm font-medium leading-tight">
                  {item.nome}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold">
                    {formatCurrency(item.preco)}
                  </span>
                  {!compact && (
                    <Badge
                      variant="secondary"
                      className="shrink-0 whitespace-nowrap text-[10px]"
                    >
                      {item.estoque > 0 ? `${item.estoque} em estoque` : "Esgotado"}
                    </Badge>
                  )}
                </div>

                {qty === 0 ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-auto w-full"
                    disabled={item.estoque <= 0}
                    onClick={() => onQtyChange(item.id, 1)}
                  >
                    {item.estoque <= 0 ? "Esgotado" : "Adicionar"}
                  </Button>
                ) : (
                  <div className="mt-auto flex items-center justify-between rounded-lg border">
                    <button
                      className="flex size-7 items-center justify-center text-muted-foreground hover:text-foreground"
                      onClick={() => onQtyChange(item.id, Math.max(0, qty - 1))}
                    >
                      <Minus className="size-3.5" />
                    </button>
                    <span className="text-xs font-medium">{qty}</span>
                    <button
                      className="flex size-7 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                      disabled={qty >= item.estoque}
                      onClick={() => onQtyChange(item.id, qty + 1)}
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
