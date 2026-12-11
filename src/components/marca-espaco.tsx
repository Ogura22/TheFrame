import { cn } from "@/lib/utils";

/** Selo discreto "powered by The Frame", padrão de produtos white label. */
export function PoweredBy({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-baseline gap-1 whitespace-nowrap text-[10px] leading-none text-muted-foreground",
        className
      )}
    >
      <span className="uppercase tracking-[0.12em]">powered by</span>
      <span className="font-semibold tracking-tight text-foreground/70">The Frame</span>
    </span>
  );
}

/**
 * Marca do espaço no topo da tela do cliente: a logo (ou o nome, se não
 * houver logo) e, ao lado, o "powered by The Frame". No celular o selo fica
 * embaixo da logo para não disputar espaço com o avatar.
 */
export function MarcaEspaco({
  nome,
  logoUrl,
}: {
  nome: string;
  logoUrl: string | null;
}) {
  return (
    <span className="flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt={nome}
          className="h-7 w-auto max-w-[140px] object-contain object-left sm:h-9 sm:max-w-[180px]"
        />
      ) : (
        <span className="truncate text-base font-semibold tracking-tight">{nome}</span>
      )}
      <span className="hidden h-5 w-px bg-border sm:block" aria-hidden />
      <PoweredBy />
    </span>
  );
}
