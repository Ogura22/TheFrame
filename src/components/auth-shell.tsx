import Link from "next/link";

export function AuthShell({
  titulo,
  subtitulo,
  children,
  rodape,
  largo = false,
}: {
  titulo: string;
  subtitulo?: string;
  children: React.ReactNode;
  rodape?: React.ReactNode;
  largo?: boolean;
}) {
  return (
    <div className="relative">
      <div
        className={`relative mx-auto flex min-h-[calc(100vh-4rem)] flex-col justify-center px-4 py-12 ${
          largo ? "max-w-xl" : "max-w-md"
        }`}
      >
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {titulo}
          </h1>
          {subtitulo && (
            <p className="mt-2 text-sm text-muted-foreground">{subtitulo}</p>
          )}
        </div>
        <div className="mt-8">{children}</div>
        {rodape && (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            {rodape}
          </p>
        )}
      </div>
    </div>
  );
}

export function LinkDestaque({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="font-medium text-foreground underline underline-offset-2 hover:text-primary"
    >
      {children}
    </Link>
  );
}
