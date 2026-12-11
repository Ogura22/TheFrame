"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

// Carrossel de fotos da sala: arrasta para o lado (scroll-snap) no celular e
// no trackpad; setas aparecem no hover no desktop. Sem fotos, um fundo neutro.
export function SalaCarrossel({
  fotos,
  nome,
  className,
}: {
  fotos: string[];
  nome: string;
  className?: string;
}) {
  const trilhoRef = useRef<HTMLDivElement>(null);
  const [atual, setAtual] = useState(0);

  if (fotos.length === 0) {
    return (
      <div
        className={cn(
          "flex aspect-[4/3] items-center justify-center bg-muted text-muted-foreground",
          className
        )}
      >
        <ImageOff className="size-6" />
      </div>
    );
  }

  function irPara(i: number) {
    const trilho = trilhoRef.current;
    if (!trilho) return;
    const alvo = Math.max(0, Math.min(fotos.length - 1, i));
    trilho.scrollTo({ left: alvo * trilho.clientWidth, behavior: "smooth" });
  }

  function aoRolar() {
    const trilho = trilhoRef.current;
    if (!trilho || trilho.clientWidth === 0) return;
    setAtual(Math.round(trilho.scrollLeft / trilho.clientWidth));
  }

  const seta =
    "absolute top-1/2 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm transition-opacity hover:bg-background sm:flex sm:opacity-0 sm:group-hover:opacity-100 disabled:!opacity-0";

  return (
    <div className={cn("group relative aspect-[4/3] overflow-hidden bg-muted", className)}>
      <div
        ref={trilhoRef}
        onScroll={aoRolar}
        className="flex size-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {fotos.map((url, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={url}
            src={url}
            alt={`${nome} — foto ${i + 1} de ${fotos.length}`}
            loading={i === 0 ? "eager" : "lazy"}
            draggable={false}
            className="size-full shrink-0 snap-center object-cover"
          />
        ))}
      </div>

      {fotos.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Foto anterior"
            disabled={atual === 0}
            onClick={(e) => {
              e.stopPropagation();
              irPara(atual - 1);
            }}
            className={cn(seta, "left-2")}
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Próxima foto"
            disabled={atual === fotos.length - 1}
            onClick={(e) => {
              e.stopPropagation();
              irPara(atual + 1);
            }}
            className={cn(seta, "right-2")}
          >
            <ChevronRight className="size-4" />
          </button>
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1.5">
            {fotos.map((url, i) => (
              <span
                key={url}
                className={cn(
                  "size-1.5 rounded-full bg-white/60 shadow transition-all",
                  i === atual && "w-4 bg-white"
                )}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
