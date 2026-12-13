/** Copia texto com fallback para navegadores sem Clipboard API (ou fora de contexto seguro). */
export async function copyText(text: string, fallbackEl?: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = fallbackEl ?? document.createElement("textarea");
    const temporary = !fallbackEl;
    if (temporary) {
      el.value = text;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
    }
    try {
      el.focus();
      el.select();
      el.setSelectionRange(0, text.length);
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      if (temporary) el.remove();
    }
  }
}

/**
 * Copia e abre o link no mesmo toque. A abertura precisa ser síncrona: o Safari bloqueia
 * janelas abertas depois de um await.
 */
export async function copyAndOpen(text: string, url: string | null, fallbackEl?: HTMLTextAreaElement | null): Promise<boolean> {
  const copying = copyText(text, fallbackEl);
  if (url) window.open(url, "_blank", "noopener,noreferrer");
  return copying;
}
