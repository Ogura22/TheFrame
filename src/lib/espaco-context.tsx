"use client";

import { createContext, useContext, type ReactNode } from "react";

interface EspacoContextValue {
  espacoId: string;
  espacoNome: string;
}

const EspacoContext = createContext<EspacoContextValue | null>(null);

export function EspacoProvider({
  espacoId,
  espacoNome,
  children,
}: EspacoContextValue & { children: ReactNode }) {
  return (
    <EspacoContext.Provider value={{ espacoId, espacoNome }}>
      {children}
    </EspacoContext.Provider>
  );
}

export function useEspaco() {
  const ctx = useContext(EspacoContext);
  if (!ctx) throw new Error("useEspaco deve ser usado dentro de EspacoProvider");
  return ctx;
}
