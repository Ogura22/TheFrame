"use client";

import { PlanosConteudo } from "@/components/planos-conteudo";

export default function PlanosPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Planos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Escolha o plano que combina com a sua rotina neste espaço.
        </p>
      </div>
      <div className="mt-10">
        <PlanosConteudo />
      </div>
    </div>
  );
}
