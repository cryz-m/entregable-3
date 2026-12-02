import type { Profile, LeaderRow, Seal } from "../lib/club";
import { OPPONENTS } from "../config";
import { formatShortDate, memberLabel, memberNumber, signed } from "../lib/format";
import { pieceImage, resultShort } from "../lib/chess";
import { shortSeal as shortHash } from "../lib/seal";

type LobbyProps = {
  address: string;
  profile: Profile | null;
  seals: Seal[];
  leaderboard: LeaderRow[];
  onPlay: (level: number) => void;
  onArchive: () => void;
  onRanking: () => void;
};

function opponentName(level: number): string {
  return OPPONENTS[level]?.name ?? "El Autómata";
}

export default function Lobby({
  address,
  profile,
  seals,
  leaderboard,
  onPlay,
  onArchive,
  onRanking,
}: LobbyProps) {
  const recent = seals.slice(0, 4);
  const games = profile?.games ?? 0;
  const rate = games ? Math.round(((profile?.wins ?? 0) / games) * 100) : 0;

  return (
    <main className="shell lobby">
      <section className="lobby-hero">
        <div className="lobby-hero-copy">
          <span className="eyebrow">Club abierto · temporada 2026</span>
          <h1>
            La mesa está puesta,
            <br />
            <em>socio {memberNumber(address)}</em>.
          </h1>
          <p>
            Elige un rival de latón, juega tu partida y firma el acta. El club
            recuerda cada jugada; tú decides cuánto tiempo quieres quedarte
            mirando el tablero.
          </p>
          <div className="hero-meta">
            <span>
              <b>{OPPONENTS.length}</b> rivales
            </span>
            <span className="meta-rule" />
            <span>
              <b>7</b> días de revisión
            </span>
            <span className="meta-rule" />
            <span>
              <b>1</b> sello por partida
            </span>
          </div>
        </div>

        <article className="member-card">
          <div className="member-card-top">
            <span className="eyebrow">Carné de socio</span>
            <span className="member-chip">{memberLabel(address)}</span>
          </div>
          <div className="member-rating">
            <span className="rating-number">{profile?.rating ?? "—"}</span>
            <span className="rating-caption">ELO del club</span>
          </div>
          <div className="member-record">
            <div>
              <b>{profile?.wins ?? 0}</b>
              <small>victorias</small>
            </div>
            <div>
              <b>{profile?.draws ?? 0}</b>
              <small>tablas</small>
            </div>
            <div>
              <b>{profile?.losses ?? 0}</b>
              <small>derrotas</small>
            </div>
            <div>
              <b>{rate}%</b>
              <small>aprovechamiento</small>
            </div>
          </div>
          <div className="member-foot">
            <span>
              {games === 0
                ? "Todavía sin actas"
                : `${games} ${games === 1 ? "partida sellada" : "partidas selladas"}`}
            </span>
            <span className="member-seal" aria-hidden="true">
              G
            </span>
          </div>
        </article>
      </section>

      <div className="lobby-grid">
        <div className="lobby-main">
          <div className="section-heading">
            <div>
              <span className="eyebrow">El cartel de la semana</span>
              <h2>Elige rival</h2>
            </div>
            <span className="section-note">Todos juegan con negras</span>
          </div>

          <div className="rival-list">
            {OPPONENTS.map((opponent) => (
              <article className="rival-card" key={opponent.level}>
                <div className="rival-avatar">
                  <img src={pieceImage("b", "n")} alt="" />
                </div>
                <div className="rival-info">
                  <span className="rival-tag">{opponent.tag}</span>
                  <h3>{opponent.name}</h3>
                  <p>{opponent.blurb}</p>
                </div>
                <div className="rival-rating">
                  <small>ELO</small>
                  <b>{opponent.rating}</b>
                </div>
                <button
                  className="btn btn-small"
                  onClick={() => onPlay(opponent.level)}
                >
                  Sentarse
                </button>
              </article>
            ))}
          </div>

          <div className="section-heading section-heading-spaced">
            <div>
              <span className="eyebrow">Memoria del club</span>
              <h2>Últimas actas</h2>
            </div>
            <button className="link-button" onClick={onArchive}>
              Ver el libro completo <span aria-hidden="true">→</span>
            </button>
          </div>

          {recent.length === 0 ? (
            <div className="empty-card">
              <img src={pieceImage("w", "p")} alt="" />
              <div>
                <b>El libro está en blanco.</b>
                <p>Tu primera acta abrirá la temporada. Elige rival y mueve.</p>
              </div>
              <button className="btn btn-ghost btn-small" onClick={() => onPlay(1)}>
                Abrir la temporada
              </button>
            </div>
          ) : (
            <div className="mini-actas">
              {recent.map((seal) => {
                const delta = seal.rating_after - seal.rating_before;
                return (
                  <button
                    className="mini-acta"
                    key={String(seal.id)}
                    onClick={onArchive}
                  >
                    <span className={`result-chip outcome-${seal.outcome}`}>
                      {resultShort(seal.outcome)}
                    </span>
                    <span className="mini-acta-main">
                      <b>{opponentName(seal.level)}</b>
                      <small>{formatShortDate(seal.played_at)}</small>
                    </span>
                    <span className={delta >= 0 ? "delta up" : "delta down"}>
                      {signed(delta)}
                    </span>
                    <span className="mini-seal">{shortHash(seal.seal)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside className="lobby-aside">
          <section className="side-card rules-card">
            <span className="eyebrow">La regla de la casa</span>
            <h2>Siete días para revisar</h2>
            <p>
              Al cerrar una partida, el acta queda en revisión durante una
              semana. Después, el ELO y el resultado se graban en el libro y ya
              no se mueven.
            </p>
            <div className="rule-track">
              <span className="rule-step is-done">
                <b>1</b> Juegas
              </span>
              <span className="rule-step is-done">
                <b>2</b> Sellas
              </span>
              <span className="rule-step">
                <b>3</b> Revisión
              </span>
              <span className="rule-step">
                <b>4</b> Definitivo
              </span>
            </div>
          </section>

          <section className="side-card leaderboard-card">
            <div className="card-heading">
              <div>
                <span className="eyebrow">Cartel de honor</span>
                <h2>Clasificación</h2>
              </div>
              <button className="link-button" onClick={onRanking}>
                Ver más
              </button>
            </div>
            {leaderboard.length === 0 ? (
              <p className="side-empty">
                La clasificación espera su primera acta. Siéntate y reclama el
                primer puesto.
              </p>
            ) : (
              <ol className="leader-list">
                {leaderboard.map((row, index) => (
                  <li
                    key={row.player}
                    className={row.player === address ? "is-you" : ""}
                  >
                    <span className="leader-pos">{index + 1}</span>
                    <span className="leader-name">
                      {row.player === address ? "Tú" : `Socio ${row.player.slice(-4).toUpperCase()}`}
                    </span>
                    <span className="leader-rating">{row.rating}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>

      <p className="season-note">
        Temporada de prácticas del club · sin dinero real · tu carné solo sirve
        para la mesa.
      </p>
    </main>
  );
}
