import Image from "next/image";
import Link from "next/link";

export default function Landing() {
  return (
    <div className="public">
      <div className="public-inner">
        <Image src="/brand/kedot-logo-transparente.png" alt="Kedot." width={2172} height={724} priority className="logo" />
        <p className="tagline">Seu próximo passo começa aqui.</p>
        <p style={{ color: "rgba(255,255,255,.7)", fontSize: 15, maxWidth: 340 }}>
          Planeje o dia, acompanhe seus projetos e retome cada tarefa no ChatGPT ou no Claude com o prompt pronto.
        </p>

        <div className="preview" aria-label="Exemplo de ponto salvo">
          <div className="label">
            <span className="mint-dot" /> Ponto salvo · WELL WIN
          </div>
          <p style={{ fontWeight: 600, margin: "8px 0 4px" }}>Preparar a aula sobre falso rompimento</p>
          <p className="small muted" style={{ marginBottom: 14 }}>
            Estrutura da aula pronta. Falta criar um exercício e o gabarito. · 45 min
          </p>
          <Link href="/entrar?para=/hoje" className="btn btn-primary btn-block">
            Continuar com IA
          </Link>
        </div>

        <Link href="/entrar" className="btn btn-primary btn-block">
          Entrar na Kedot
        </Link>
        <p className="foot">Instale pelo Safari: Compartilhar → Adicionar à Tela de Início.</p>
      </div>
    </div>
  );
}
