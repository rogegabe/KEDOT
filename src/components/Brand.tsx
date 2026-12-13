import Link from "next/link";

/** “Kedot.” em texto, com o ponto final verde-menta. */
export function Wordmark({ href = "/hoje", size = 24 }: { href?: string; size?: number }) {
  return (
    <Link href={href} className="wordmark" style={{ fontSize: size }} aria-label="Kedot">
      Kedot<span className="dot">.</span>
    </Link>
  );
}
