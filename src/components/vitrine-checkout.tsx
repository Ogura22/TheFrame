"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Minus, Plus, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/mock-data";
import { ItemsCatalog, type CatalogItem } from "@/components/items-catalog";

/**
 * Vitrine de itens no checkout, no estilo "Peça também": fileira horizontal
 * de cards com foto grande e "+" em um toque, sem sair da tela. Os mais
 * vendidos vêm primeiro e ganham selo. "Ver todos" abre a lista completa,
 * com busca e categorias.
 */
export function VitrineCheckout({
  itens,
  cart,
  onQtyChange,
  vendidos = {},
}: {
  itens: CatalogItem[];
  cart: Record<string, number>;
  onQtyChange: (itemId: string, qty: number) => void;
  /** Quantidade vendida por item (últimos 90 dias), para ordenar e destacar. */
  vendidos?: Record<string, number>;
}) {
  const [verTodos, setVerTodos] = useState(false);
  const trilho = useRef<HTMLDivElement>(null);

  // Esgotados não entram na vitrine (continuam visíveis em "ver todos").
  const disponiveis = itens
    .filter((i) => i.estoque > 0)
    .sort((a, b) => (vendidos[b.id] ?? 0) - (vendidos[a.id] ?? 0));
  const maisVendidos = new Set(
    disponiveis
      .filter((i) => (vendidos[i.id] ?? 0) > 0)
      .slice(0, 2)
      .map((i) => i.id)
  );

  if (itens.length === 0) return null;

  function rolar(direcao: 1 | -1) {
    trilho.current?.scrollBy({ left: direcao * 280, behavior: "smooth" });
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="font-medium">Turbine sua sessão</p>
          <p className="text-xs text-muted-foreground">
            Adicione com um toque. Fica pronto na sala quando você chegar.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVerTodos((v) => !v)}
          className="shrink-0 text-xs font-medium text-primary hover:underline"
        >
          {verTodos ? "Ocultar lista" : `Ver todos (${itens.length})`}
        </button>
      </div>

      {disponiveis.length > 0 && (
        <div className="relative min-w-0">
          <div
            ref={trilho}
            className="flex w-full snap-x snap-mandatory gap-3 overflow-x-auto px-px pb-2 pt-px [scrollbar-width:thin]"
          >
            {disponiveis.map((item) => {
              const qty = cart[item.id] ?? 0;
              return (
                <div
                  key={item.id}
                  className={cn(
                    "w-32 shrink-0 snap-start rounded-xl border bg-card p-1.5 transition-shadow",
                    qty > 0 && "border-primary ring-1 ring-primary"
                  )}
                >
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.imagem}
                      alt={item.nome}
                      className="aspect-square w-full rounded-lg bg-muted object-cover"
                    />
                    {maisVendidos.has(item.id) && (
                      <span className="absolute left-1 top-1 flex items-center gap-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950 shadow-sm">
                        <Star className="size-2.5 fill-current" />
                        Mais vendido
                      </span>
                    )}
                    {qty === 0 ? (
                      <button
                        type="button"
                        aria-label={`Adicionar ${item.nome}`}
                        onClick={() => onQtyChange(item.id, 1)}
                        className="absolute bottom-1.5 right-1.5 flex size-8 items-center justify-center rounded-full bg-background text-foreground shadow-md ring-1 ring-black/5 transition-transform hover:scale-105 active:scale-95"
                      >
                        <Plus className="size-4" />
                      </button>
                    ) : (
                      <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between rounded-full bg-primary text-primary-foreground shadow-md">
                        <button
                          type="button"
                          aria-label={`Remover um ${item.nome}`}
                          onClick={() => onQtyChange(item.id, Math.max(0, qty - 1))}
                          className="flex size-7 items-center justify-center"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <span className="text-xs font-semibold">{qty}</span>
                        <button
                          type="button"
                          aria-label={`Adicionar mais um ${item.nome}`}
                          disabled={qty >= item.estoque}
                          onClick={() => onQtyChange(item.id, qty + 1)}
                          className="flex size-7 items-center justify-center disabled:opacity-40"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="px-0.5 pt-1.5">
                    <p className="line-clamp-2 min-h-[2rem] text-xs font-medium leading-4">
                      {item.nome}
                    </p>
                    <p className="text-sm font-semibold">{formatCurrency(item.preco)}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {disponiveis.length > 3 && (
            <>
              <button
                type="button"
                aria-label="Ver itens anteriores"
                onClick={() => rolar(-1)}
                className="absolute left-0 top-[38%] hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-background shadow-md ring-1 ring-black/5 sm:flex"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Ver mais itens"
                onClick={() => rolar(1)}
                className="absolute right-0 top-[38%] hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-background shadow-md ring-1 ring-black/5 sm:flex"
              >
                <ChevronRight className="size-4" />
              </button>
            </>
          )}
        </div>
      )}

      {verTodos && (
        <ItemsCatalog itens={itens} cart={cart} onQtyChange={onQtyChange} compact />
      )}
    </div>
  );
}
