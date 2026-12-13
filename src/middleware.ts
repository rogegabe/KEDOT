import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const APP_ROUTES = ["/hoje", "/projetos", "/caixa", "/tarefa", "/configuracoes", "/sincronizar"];
const LOCAL_SESSION_COOKIE = "kedot_local_session";

/** Renova a sessão do Supabase e protege as telas do app. */
export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let signedIn = false;

  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) req.cookies.set(name, value);
          res = NextResponse.next({ request: req });
          for (const { name, value, options } of list) res.cookies.set(name, value, options);
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    signedIn = Boolean(data.user);
  } else {
    signedIn = req.cookies.get(LOCAL_SESSION_COOKIE)?.value === "1";
  }

  const path = req.nextUrl.pathname;
  const isApp = APP_ROUTES.some((r) => path === r || path.startsWith(`${r}/`));
  if (isApp && !signedIn) {
    const to = req.nextUrl.clone();
    to.pathname = "/entrar";
    to.search = path === "/hoje" ? "" : `?para=${encodeURIComponent(path)}`;
    return NextResponse.redirect(to);
  }
  if ((path === "/" || path === "/entrar") && signedIn) {
    const to = req.nextUrl.clone();
    to.pathname = "/hoje";
    to.search = "";
    return NextResponse.redirect(to);
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api|auth/callback|sw.js|manifest.webmanifest|icons|brand|favicon.ico).*)"],
};
