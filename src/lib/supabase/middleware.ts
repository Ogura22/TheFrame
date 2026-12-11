import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type TipoPerfil = "super_admin" | "anfitriao" | "recepcao" | "cliente";

function homeParaTipo(tipo: TipoPerfil) {
  if (tipo === "super_admin") return "/admin";
  if (tipo === "anfitriao" || tipo === "recepcao") return "/espaco";
  return "/cliente";
}

const PUBLICAS = ["/", "/login", "/cadastro"];

function ehPublica(pathname: string) {
  return PUBLICAS.includes(pathname) || pathname.startsWith("/cadastro/");
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { pathname } = request.nextUrl;

  // Rota de redefinição de senha precisa ficar acessível mesmo sem sessão
  // "normal" — o link do e-mail de recuperação só estabelece a sessão no
  // navegador (client-side), depois que esta resposta já foi enviada.
  if (pathname === "/redefinir-senha") return supabaseResponse;

  // Webhook do Asaas: chamado pelo servidor do Asaas, sem sessão. A rota
  // valida o próprio token.
  if (pathname === "/api/asaas/webhook") return supabaseResponse;

  // Importante: não rodar lógica entre createServerClient e getUser().
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const ehRotaPublica = ehPublica(pathname);

  if (!user) {
    if (ehRotaPublica) return supabaseResponse;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  const { data: perfil } = await supabase
    .from("perfis")
    .select("tipo")
    .eq("id", user.id)
    .single();

  // Sem perfil (trigger não rodou, RLS ou conta antiga): não adivinhar o tipo,
  // senão o proxy e o layout se redirecionam um ao outro em loop. Deixa passar
  // e o layout de cada área mostra a mensagem.
  if (!perfil) return supabaseResponse;

  const tipo = perfil.tipo as TipoPerfil;
  const home = homeParaTipo(tipo);

  if (ehRotaPublica) {
    const url = request.nextUrl.clone();
    url.pathname = home;
    return NextResponse.redirect(url);
  }

  const areaPermitida =
    (pathname.startsWith("/cliente") && tipo === "cliente") ||
    (pathname.startsWith("/espaco") &&
      ["anfitriao", "recepcao", "super_admin"].includes(tipo)) ||
    (pathname.startsWith("/admin") && tipo === "super_admin");

  if (
    (pathname.startsWith("/cliente") ||
      pathname.startsWith("/espaco") ||
      pathname.startsWith("/admin")) &&
    !areaPermitida
  ) {
    const url = request.nextUrl.clone();
    url.pathname = home;
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
