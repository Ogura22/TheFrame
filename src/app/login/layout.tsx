import { redirecionaSeLogado } from "@/lib/redireciona-logado";

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  await redirecionaSeLogado();
  return children;
}
