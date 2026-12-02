import { OPPONENTS } from "../config";
import type { LeaderRow, Profile } from "../lib/club";
import { memberNumber } from "../lib/format";
import { pieceImage } from "../lib/chess";

type RankingProps = {
  address: string;
  profile: Profile | null;
  leaderboard: LeaderRow[];
  onPlay: (level: number) => void;
};

export default function Ranking({
  address,
  profile,
  leaderboard,
  onPlay,
}: RankingProps) {
  const inBoard = leaderboard.some((row) => row.player === address);
  const fifth = leaderboard[4]?.rating ?? 0;
  const gap = Math.max(0, fifth + 1 - (profile?.rating ?? 0));

  return (
    <main className="shell ranking">
      <header className="page-head">
        <span className="eyebrow">Cartel de honor</span>
        <h1>Clasificación</h1>
        <p>
          El ELO del club se mueve con cada acta sellada. Cinco nombres caben en
          el cartel; el resto espera su turno en el libro.
        </p>
      </header>

      <div className="ranking-grid">
        <section className="ranking-board">
          <div className="ranking-head">
            <span>Puesto</span>
            <span>Socio</span>
            <span>Partidas</span>
            <span>ELO</span>
          </div>
          {leaderboard.length === 0 ? (
            <div className="ranking-empty">
              <img src={pieceImage("b", "r")} alt="" />
              <h2>El cartel está vacío.</h2>
              <p>La primera acta sellada ocupará el primer puesto.</p>
              <button className="btn" onClick={() => onPlay(1)}>
                Reclamar el primer puesto
              </button>
            </div>
          ) : (
            <ol className="ranking-list">
              {leaderboard.map((row, index) => (
                <li
                  key={row.player}
                  className={row.player === address ? "is-you" : ""}
                >
                  <span className={`rank-number rank-${index + 1}`}>
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="rank-member">
                    <b>
                      {row.player === address
                        ? "Tú"
                        : `Socio ${memberNumber(row.player)}`}
                    </b>
                    <small>
                      {index === 0
                        ? "campeón vigente"
                        : index === 1
                          ? "segunda mesa"
                          : "socio del club"}
                    </small>
                  </span>
                  <span className="rank-games">{row.games}</span>
                  <span className="rank-rating">{row.rating}</span>
                </li>
              ))}
            </ol>
          )}

          {profile && (
            <div className={`your-rank ${inBoard ? "is-in" : ""}`}>
              <span className="eyebrow">Tu cartel</span>
              <b>{profile.rating} ELO</b>
              <small>
                {inBoard
                  ? "Estás en el cartel de honor."
                  : gap > 0
                    ? `Te faltan ${gap} puntos para entrar entre los cinco.`
                    : "Estás a las puertas del cartel."}
              </small>
            </div>
          )}
        </section>

        <aside className="ranking-aside">
          <section className="side-card">
            <span className="eyebrow">Rivales de latón</span>
            <h2>El cartel de abajo</h2>
            <p>
              Los autómatas también tienen ELO. Ganar al Maestro de Latón vale
              más que ganar al Novato.
            </p>
            <div className="rival-mini-list">
              {OPPONENTS.map((opponent) => (
                <div className="rival-mini" key={opponent.level}>
                  <div className="rival-mini-name">
                    <img src={pieceImage("b", "n")} alt="" />
                    <span>
                      <b>{opponent.name}</b>
                      <small>{opponent.tag}</small>
                    </span>
                  </div>
                  <span className="rival-mini-rating">{opponent.rating}</span>
                  <button
                    className="quiet-button"
                    onClick={() => onPlay(opponent.level)}
                  >
                    Retar
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="side-card rules-card small">
            <span className="eyebrow">Cómo sube el ELO</span>
            <h2>Gana, empata, pierde</h2>
            <p>
              Cada partida se calcula contra el ELO del rival. Una victoria
              contra el Maestro suma más que una contra el Novato; una derrota
              contra el Novato cuesta más.
            </p>
          </section>
        </aside>
      </div>
    </main>
  );
}
