import { Chess, type Move, type Square } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { OPPONENTS } from "../config";
import {
  ClubError,
  readActa,
  previewGame,
  submitGame,
  type Profile,
  type Seal,
} from "../lib/club";
import {
  encodeMove,
  decodeMove,
  pieceImage,
  reasonLabel,
  sanEs,
  statusLabel,
} from "../lib/chess";
import { computeActaHash } from "../lib/seal";
import { memberLabel } from "../lib/format";
import Board, { type BoardTarget } from "./Board";
import Modal from "./Modal";
import SealCertificate, { type VerifyState } from "./SealCertificate";

type GameViewProps = {
  address: string;
  profile: Profile | null;
  level: number;
  onExit: () => void;
  onSealed: () => void;
  onToast: (message: string) => void;
};

type Phase = "play" | "end";

const PROMO_LABEL: Record<string, string> = {
  q: "dama",
  r: "torre",
  b: "alfil",
  n: "caballo",
};

function errorText(error: unknown): string {
  if (error instanceof ClubError) return error.message;
  if (error instanceof Error) return error.message;
  return "Algo no salió bien en la mesa.";
}

function kingSquare(game: Chess, color: "w" | "b"): string | null {
  for (const row of game.board()) {
    for (const piece of row) {
      if (piece && piece.type === "k" && piece.color === color) {
        return piece.square;
      }
    }
  }
  return null;
}

export default function GameView({
  address,
  profile,
  level,
  onExit,
  onSealed,
  onToast,
}: GameViewProps) {
  const opponent = OPPONENTS[level] ?? OPPONENTS[1];
  const gameRef = useRef(new Chess());
  const moveListRef = useRef<HTMLDivElement>(null);
  const [fen, setFen] = useState(() => gameRef.current.fen());
  const [humanMoves, setHumanMoves] = useState<number[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{
    from: string;
    to: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>("play");
  const [status, setStatus] = useState(0);
  const [seal, setSeal] = useState<Seal | null>(null);
  const [sealing, setSealing] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [sealError, setSealError] = useState<string | null>(null);
  const [verifyState, setVerifyState] = useState<VerifyState>("idle");
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
  } | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);

  const game = gameRef.current;
  const history = game.history().map(sanEs);
  const verboseHistory = game.history({ verbose: true });
  const turn = game.turn();
  const checkSquare = game.inCheck()
    ? kingSquare(game, turn)
    : null;

  const targets: BoardTarget[] = useMemo(() => {
    if (!selected) return [];
    return game
      .moves({ square: selected as Square, verbose: true })
      .map((move: Move) => ({
        to: move.to,
        promotion: move.promotion,
      }));
  }, [game, selected, fen]);

  const moveRows = useMemo(() => {
    const rows: Array<{ number: number; white?: string; black?: string }> = [];
    for (let index = 0; index < history.length; index += 2) {
      rows.push({
        number: index / 2 + 1,
        white: history[index],
        black: history[index + 1],
      });
    }
    return rows;
  }, [history]);

  const captured = useMemo(() => {
    const byWhite: string[] = [];
    const byBlack: string[] = [];
    for (const move of verboseHistory) {
      if (!move.captured) continue;
      if (move.color === "w") byWhite.push(move.captured);
      else byBlack.push(move.captured);
    }
    return { byWhite, byBlack };
  }, [verboseHistory]);

  useEffect(() => {
    if (moveListRef.current) {
      moveListRef.current.scrollTop = moveListRef.current.scrollHeight;
    }
  }, [history.length]);

  useEffect(() => {
    setSelected(null);
  }, [fen]);

  const playMove = async (from: string, to: string, promotion?: string) => {
    if (busy || phase !== "play") return;
    const move = game.move({ from, to, promotion });
    if (!move) return;
    const encoded = encodeMove(move);
    const nextHuman = [...humanMoves, encoded];
    setHumanMoves(nextHuman);
    setFen(game.fen());
    setLastMove({ from, to });
    setSelected(null);
    setBusy(true);

    try {
      const preview = await previewGame(address, level, nextHuman);
      setStatus(preview.status);

      if (preview.bot_reply !== null) {
        const reply = decodeMove(preview.bot_reply);
        const applied = game.move({
          from: reply.from,
          to: reply.to,
          promotion: reply.promotion,
        });
        if (!applied) {
          throw new ClubError(
            "La respuesta del autómata no encaja en esta mesa. La partida se detuvo.",
          );
        }
        setFen(game.fen());
        setLastMove({ from: reply.from, to: reply.to });
        setStatus(preview.status);
        if (preview.status !== 0) setPhase("end");
      } else {
        if (preview.status === 0) {
          throw new ClubError(
            "La mesa no encontró la respuesta del autómata. La partida se detuvo.",
          );
        }
        setPhase("end");
      }
    } catch (error) {
      onToast(errorText(error));
      setPhase("end");
      setStalled(true);
      setSealError(
        "La mesa perdió el hilo de esta partida. Vuelve a empezar para no dejar un acta a medias.",
      );
    } finally {
      setBusy(false);
    }
  };

  const onSquareClick = (square: string) => {
    if (busy || phase !== "play") return;
    if (selected) {
      const matches = targets.filter((target) => target.to === square);
      if (matches.length > 0) {
        const promotions = matches.filter((target) => target.promotion);
        if (promotions.length > 1) {
          setPendingPromotion({ from: selected, to: square });
          return;
        }
        void playMove(selected, square, promotions[0]?.promotion);
        return;
      }
    }
    const piece = game.get(square as Square);
    if (piece && piece.color === "w") {
      setSelected(square);
    } else {
      setSelected(null);
    }
  };

  const finishSeal = async (resign: boolean) => {
    setSealing(true);
    setSealError(null);
    try {
      const record = await submitGame(address, level, humanMoves, resign);
      setSeal(record);
      onSealed();

      const localMoves = gameRef.current
        .history({ verbose: true })
        .map((move) => encodeMove(move));
      const localHash = await computeActaHash({
        player: address,
        gameId: record.id,
        level,
        playedAt: record.played_at,
        outcome: record.outcome,
        moves: localMoves,
      });
      setVerifyState(localHash === record.seal ? "ok" : "mismatch");
    } catch (error) {
      setSealError(errorText(error));
    } finally {
      setSealing(false);
    }
  };

  const verifyOnChain = async () => {
    if (!seal) return;
    setVerifyState("checking");
    try {
      const acta = await readActa(seal.id);
      if (!acta) {
        setVerifyState("expired");
        return;
      }
      const hash = await computeActaHash({
        player: acta.player,
        gameId: acta.id,
        level: acta.level,
        playedAt: acta.played_at,
        outcome: acta.outcome,
        moves: acta.moves,
      });
      setVerifyState(hash === seal.seal ? "ok" : "mismatch");
    } catch {
      setVerifyState("expired");
    }
  };

  const restart = () => {
    gameRef.current = new Chess();
    setFen(gameRef.current.fen());
    setHumanMoves([]);
    setSelected(null);
    setLastMove(null);
    setPhase("play");
    setStatus(0);
    setBusy(false);
    setSeal(null);
    setSealError(null);
    setStalled(false);
    setVerifyState("idle");
  };

  const closeCertificate = () => {
    setSeal(null);
    onExit();
  };

  const exitRequest = () => {
    if (phase === "play" && humanMoves.length > 0) {
      setConfirmExit(true);
    } else {
      onExit();
    }
  };

  const outcomeLabel =
    status === 0
      ? "Partida detenida"
      : status === 2
        ? "Derrota"
        : statusLabel(status);

  return (
    <main className="game-page shell">
      <div className="game-top">
        <button className="link-back" onClick={exitRequest}>
          <span aria-hidden="true">←</span> Volver al club
        </button>
        <div className="game-heading">
          <span className="eyebrow">Mesa 3 · partida de club</span>
          <h1>
            {opponent.name} <span>vs</span> {profile ? memberLabel(address) : "tú"}
          </h1>
        </div>
        <div className="game-badge">
          <img src={pieceImage("b", "n")} alt="" />
          <span>{opponent.rating} ELO</span>
        </div>
      </div>

      <div className="game-grid">
        <section className="board-column" aria-label="Tablero">
          <div className="board-meta">
            <span className="player-dot player-dot-black" />
            <b>{opponent.name}</b>
            <span className="meta-sep">·</span>
            <span>negras</span>
            <span className="board-meta-right">sin reloj</span>
          </div>

          <div className="board-wrap">
            <Board
              fen={fen}
              selected={selected}
              targets={targets}
              lastMove={lastMove}
              checkSquare={checkSquare}
              onSquareClick={onSquareClick}
              disabled={busy || phase !== "play"}
            />
            {phase === "end" && !seal && (
              <div className="board-overlay">
                <div className="result-card">
                  <span className="eyebrow">Acta cerrada</span>
                  <h2 aria-live="polite">{outcomeLabel}</h2>
                  <p className="result-reason">
                    {status === 0
                      ? "La mesa no pudo continuar"
                      : reasonLabel(
                          status === 1 || status === 2
                            ? 1
                            : status === 3
                              ? 3
                              : status === 4
                                ? 2
                                : 4,
                        )}
                  </p>
                  <p className="result-hint">
                    Sella el acta para que la partida cuente para tu ELO.
                  </p>
                  {sealError && (
                    <p className="inline-error" role="alert">
                      {sealError}
                    </p>
                  )}
                  <div className="result-actions">
                    <button
                      className="btn"
                      onClick={() => void finishSeal(false)}
                      disabled={sealing || stalled}
                    >
                      {sealing ? "Estampando el sello…" : "Sellar el acta"}
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() => onExit()}
                      disabled={sealing}
                    >
                      Salir sin sellar
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="board-meta board-meta-bottom">
            <span className="player-dot player-dot-white" />
            <b>{profile ? memberLabel(address) : "Tú"}</b>
            <span className="meta-sep">·</span>
            <span>blancas</span>
            <span className="board-meta-right">
              {profile ? `${profile.rating} ELO` : "sin carné"}
            </span>
          </div>
        </section>

        <aside className="game-side">
          <div className="duel-card">
            <div className="duel-opponent">
              <div className="opponent-avatar">
                <img src={pieceImage("b", "n")} alt="" />
              </div>
              <div>
                <span className="eyebrow">{opponent.tag}</span>
                <h2>{opponent.name}</h2>
                <p>{opponent.blurb}</p>
              </div>
            </div>
            <div className="duel-divider" />
            <div className="turn-line" aria-live="polite">
              <span
                className={`turn-dot ${busy ? "thinking" : phase === "end" ? "over" : ""}`}
              />
              {phase === "end"
                ? "Acta cerrada"
                : busy
                  ? "El autómata estudia la posición…"
                  : turn === "w"
                    ? "Te toca mover"
                    : "El autómata responde…"}
            </div>
          </div>

          <div className="moves-card">
            <div className="card-heading">
              <span className="eyebrow">Notación de la mesa</span>
              <span className="moves-count">
                {history.length}{" "}
                {history.length === 1 ? "movimiento" : "movimientos"}
              </span>
            </div>
            <div className="moves-scroll" ref={moveListRef}>
              {moveRows.length === 0 ? (
                <p className="moves-empty">
                  El tablero espera. Mueve un peón y el club tomará nota.
                </p>
              ) : (
                <table className="moves-table">
                  <tbody>
                    {moveRows.map((row) => (
                      <tr key={row.number}>
                        <td className="move-number">{row.number}.</td>
                        <td>{row.white}</td>
                        <td className="move-black">{row.black ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {(captured.byWhite.length > 0 || captured.byBlack.length > 0) && (
              <div className="captured-row">
                <div>
                  <span className="captured-label">Tus capturas</span>
                  <span className="captured-pieces">
                    {captured.byWhite.map((piece, index) => (
                      <img
                        key={`w-${piece}-${index}`}
                        src={pieceImage("b", piece)}
                        alt=""
                      />
                    ))}
                  </span>
                </div>
                <div className="captured-right">
                  <span className="captured-pieces">
                    {captured.byBlack.map((piece, index) => (
                      <img
                        key={`b-${piece}-${index}`}
                        src={pieceImage("w", piece)}
                        alt=""
                      />
                    ))}
                  </span>
                  <span className="captured-label">Tus capturas</span>
                </div>
              </div>
            )}
          </div>

          <div className="game-actions">
            {phase === "play" && (
              <button
                className="btn btn-ghost btn-danger"
                onClick={() => setConfirmResign(true)}
                disabled={busy || sealing}
              >
                Abandonar la partida
              </button>
            )}
            {phase === "end" && !seal && (
              <button
                className="btn"
                onClick={() => void finishSeal(false)}
                disabled={sealing}
              >
                {sealing ? "Estampando el sello…" : "Sellar el acta"}
              </button>
            )}
          </div>

          <p className="game-footnote">
            Las respuestas del autómata las decide el reglamento del club, no tu
            navegador. Al cerrar la partida, el acta se guarda con un sello que
            cualquiera puede comprobar.
          </p>
        </aside>
      </div>

      {pendingPromotion && (
        <Modal
          onClose={() => setPendingPromotion(null)}
          label="Elegir pieza de promoción"
        >
          <div className="promo-card">
            <span className="eyebrow">Un peón llega a la octava</span>
            <h2>Corona el peón</h2>
            <p>Elige con qué pieza sigue la partida.</p>
            <div className="promo-options">
              {(["q", "r", "b", "n"] as const).map((piece) => (
                <button
                  key={piece}
                  className="promo-option"
                  onClick={() => {
                    const promotion = pendingPromotion;
                    setPendingPromotion(null);
                    void playMove(promotion.from, promotion.to, piece);
                  }}
                  aria-label={`Promocionar a ${PROMO_LABEL[piece]}`}
                >
                  <img src={pieceImage("w", piece)} alt="" />
                  <span>{PROMO_LABEL[piece]}</span>
                </button>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {confirmResign && (
        <Modal onClose={() => setConfirmResign(false)} label="Abandonar partida">
          <div className="confirm-card">
            <span className="eyebrow">Antes de dejar la mesa</span>
            <h2>¿Abandonar la partida?</h2>
            <p>
              El acta se sellará como derrota y tu ELO bajará. Después tendrás
              siete días para revisarla.
            </p>
            <div className="confirm-actions">
              <button
                className="btn btn-danger-solid"
                onClick={() => {
                  setConfirmResign(false);
                  void finishSeal(true);
                }}
              >
                Abandonar y sellar
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => setConfirmResign(false)}
              >
                Seguir jugando
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirmExit && (
        <Modal onClose={() => setConfirmExit(false)} label="Salir de la mesa">
          <div className="confirm-card">
            <span className="eyebrow">Partida sin acta</span>
            <h2>¿Dejar la partida a medias?</h2>
            <p>
              Esta partida no se guardará ni contará para tu ELO. El autómata
              volverá a barajar la próxima vez.
            </p>
            <div className="confirm-actions">
              <button className="btn btn-danger-solid" onClick={onExit}>
                Salir sin sellar
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => setConfirmExit(false)}
              >
                Seguir jugando
              </button>
            </div>
          </div>
        </Modal>
      )}

      {seal && (
        <SealCertificate
          seal={seal}
          opponent={opponent.name}
          member={memberLabel(address)}
          verifyState={verifyState}
          onVerify={() => void verifyOnChain()}
          onClose={closeCertificate}
          onPlayAgain={restart}
        />
      )}
    </main>
  );
}
