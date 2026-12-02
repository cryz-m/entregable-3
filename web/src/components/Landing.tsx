import Board from "./Board";
import Mark from "./Mark";

type LandingProps = {
  onConnect: () => void;
  connecting: boolean;
};

const HERO_FEN =
  "r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQ1RK1 w - - 0 1";

export default function Landing({ onConnect, connecting }: LandingProps) {
  return (
    <main className="landing">
      <section className="shell landing-hero">
        <div className="landing-copy">
          <span className="eyebrow">Club de ajedrez · desde 1897</span>
          <h1>
            El club recuerda
            <br />
            <em>cada partida.</em>
          </h1>
          <p className="landing-lead">
            Siéntate frente al autómata, juega con calma y firma el acta al
            final. Tu resultado queda sellado en el libro: siete días de
            revisión y, después, la historia es definitiva.
          </p>
          <div className="landing-actions">
            <button className="btn btn-large" onClick={onConnect} disabled={connecting}>
              {connecting ? "Abriendo la puerta…" : "Entrar al club"}
            </button>
            <a className="btn btn-ghost btn-large" href="#como-funciona">
              Cómo funciona
            </a>
          </div>
          <p className="landing-note">
            Necesitas una cuenta Varial para firmar tu carné de socio.
          </p>
        </div>

        <div className="landing-visual" aria-hidden="true">
          <div className="display-board">
            <Board fen={HERO_FEN} mini disabled />
          </div>
          <div className="floating-acta">
            <span className="eyebrow">Acta n.º 014</span>
            <b>Victoria · 34 movimientos</b>
            <span className="floating-seal">A3F1 · C09E · 77B2</span>
            <span className="floating-ok">Sello comprobado</span>
          </div>
          <div className="floating-stamp">G</div>
          <span className="visual-caption">
            Mesa 3 · El Autómata juega con negras
          </span>
        </div>
      </section>

      <section className="landing-band">
        <div className="shell band-inner">
          <span>Sin reloj</span>
          <span className="band-dot" />
          <span>Tres rivales de latón</span>
          <span className="band-dot" />
          <span>Actas verificables</span>
          <span className="band-dot" />
          <span>Una sola mesa</span>
        </div>
      </section>

      <section className="shell how" id="como-funciona">
        <div className="section-heading">
          <div>
            <span className="eyebrow">El ritual</span>
            <h2>Cómo se juega</h2>
          </div>
          <span className="section-note">Tres pasos, una partida</span>
        </div>

        <div className="how-grid">
          <article className="how-card">
            <span className="how-number">01</span>
            <h3>Elige rival</h3>
            <p>
              Del novato que juega al azar al maestro de latón que no regala
              nada. Cada rival tiene su propio ELO y su propia forma de mirar
              el tablero.
            </p>
          </article>
          <article className="how-card">
            <span className="how-number">02</span>
            <h3>Juega la partida</h3>
            <p>
              Las reglas las aplica el club, no tu navegador. El autómata
              responde con jugadas que el reglamento puede reconstruir jugada a
              jugada.
            </p>
          </article>
          <article className="how-card">
            <span className="how-number">03</span>
            <h3>Sella el acta</h3>
            <p>
              Al terminar, firmas una sola vez. El club guarda el sello de la
              partida y abre siete días de revisión. Luego, tu ELO es
              definitivo.
            </p>
          </article>
        </div>
      </section>

      <section className="shell quote-section">
        <blockquote>
          «El autómata no olvida una captura. Nosotros no olvidamos una
          partida.»
        </blockquote>
        <cite>— Acta de fundación del club</cite>
      </section>

      <footer className="shell landing-footer">
        <Mark />
        <p>
          Una mesa de prácticas para jugar sin prisa. No se mueve dinero real:
          solo piezas, actas y algo de orgullo.
        </p>
        <span className="footer-year">MMXXVI</span>
      </footer>
    </main>
  );
}
