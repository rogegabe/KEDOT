"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/client/store";
import { Wordmark } from "./Brand";
import { IconInbox, IconProjects, IconSync, IconToday } from "./Icons";

const NAV = [
  { href: "/hoje", label: "Hoje", Icon: IconToday },
  { href: "/projetos", label: "Projetos", Icon: IconProjects },
  { href: "/caixa", label: "Caixa de entrada", short: "Entrada", Icon: IconInbox },
];

function initials(email: string | null | undefined) {
  return (email ?? "K").slice(0, 1).toUpperCase();
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { data } = useStore();
  const inboxCount = data?.inbox_items.filter((i) => i.status === "open").length ?? 0;
  const active = (href: string) => path === href || path.startsWith(`${href}/`) || (href === "/hoje" && path.startsWith("/tarefa"));

  return (
    <div className="shell">
      <aside className="sidebar">
        <Wordmark size={30} />
        <nav aria-label="Principal">
          {NAV.map(({ href, label, Icon }) => (
            <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}>
              <Icon /> {label}
              {href === "/caixa" && inboxCount > 0 && !active(href) && <span className="count">{inboxCount}</span>}
            </Link>
          ))}
          <Link href="/sincronizar" aria-current={active("/sincronizar") ? "page" : undefined}>
            <IconSync /> ChatGPT
          </Link>
        </nav>
        <Link href="/configuracoes" className="profile" aria-current={path === "/configuracoes" ? "page" : undefined}>
          <span className="avatar">{initials(data?.user_email)}</span>
          <span>{data?.user_email ?? "Perfil"}</span>
        </Link>
      </aside>

      <main className="main">{children}</main>

      <nav className="bottomnav" aria-label="Principal">
        {NAV.map(({ href, label, short, Icon }) => (
          <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}>
            <Icon />
            <span>{short ?? label}</span>
            {href === "/caixa" && inboxCount > 0 && <span className="badge-count">{inboxCount}</span>}
          </Link>
        ))}
      </nav>
    </div>
  );
}

/** Cabeçalho das telas: título, subtítulo e o atalho do perfil (Configurações) no celular. */
export function TopBar({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  const { data } = useStore();
  return (
    <header className="topbar">
      <div className="grow">
        <h1>{title}</h1>
        {(sub || children) && (
          <div className="sub row wrap" style={{ gap: "4px 10px" }}>
            {sub && <span>{sub}</span>}
            {children}
          </div>
        )}
      </div>
      <Link href="/configuracoes" className="avatar" aria-label="Perfil e configurações">
        {initials(data?.user_email)}
      </Link>
    </header>
  );
}
