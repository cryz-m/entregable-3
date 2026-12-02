import { useState } from "react";
import { OPPONENTS } from "../config";
import {
  ClubError,
  readActa,
  type Acta,
  type Profile,
  type Seal,
} from "../lib/club";
import {
  movesToSan,
  reasonLabel,
  resultLabel,
  resultShort,
} from "../lib/chess";
import { computeActaHash, prettySeal, shortSeal } from "../lib/seal";
import { daysLeft, formatDate, formatDateTime, memberLabel, memberNumber, signed } from "../lib/format";
import SealCertificate, { type VerifyState } from "./SealCertificate";

type ArchiveProps = {
  address: string;
  seals: Seal[];
  profile: Profile | null;
  onPlay: (level: number) => void;
};

function opponentName(level: number): string {
  return OPPONENTS[level]?.name ?? "El Autómata";
}

function sanPairs(moves: number[]): Array<{ number: number; white: string; black?: string }> {
  try {
    const sans = movesToSan(moves);
    const rows: Array<{ number: number; white: string; black?: string }> = [];
    for (let index = 0; index < sans.length; index += 2) {
      rows.push({
        number: index / 2 + 1,
        white: sans[index],
        black: sans[index + 1],
      });
    }
    return rows;
  } catch {
    return [];
  }
}

export default function Archive({ address, seals, profile, onPlay }: ArchiveProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [actas, setActas] = useState<Record<string, Acta | null>>({});
  const [checks, setChecks] = useState<Record<string, VerifyState>>({});
  const [loading, setLoading] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [certificate, setCertificate] = useState<Seal | null>(null);

  const verify = async (seal: Seal) => {
    const key = String(seal.id);
    setChecks((current) => ({ ...current, [key]: "checking" }));
    try {
      const acta = await readActa(seal.id);
      setActas((current) => ({ ...current, [key]: acta }));
      if (!acta) {
        setChecks((current) => ({ ...current, [key]: "expired" }));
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
      setChecks((current) => ({
        ...current,
        [key]: hash === seal.seal ? "ok" : "mismatch",
      }));
    } catch (error) {
      setChecks((current) => ({
        ...current,
        [key]: error instanceof ClubError ? "expired" : "expired",
      }));
    }
  };

  const toggle = async (seal: Seal) => {
    const key = String(seal.id);
    if (open === key) {
      setOpen(null);
      return;
    }
    setOpen(key);
    if (!(key in actas)) {
      setLoading(key);
      await verify(seal);
      setLoading(null);
    }
  };

  const download = (seal: Seal, acta: Acta) => {
    const payload = {
      format: "GAMBITO-ACTA-V1",
      player: acta.player,
      id: Number(acta.id),
      level: acta.level,
      played_at: Number(acta.played_at),
      outcome: acta.outcome,
      moves: acta.moves,
      seal: seal.seal,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `acta-${seal.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const copy = async (seal: Seal) => {
    try {
      await navigator.clipboard.writeText(seal.seal);
      setCopied(String(seal.id));
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };

  return (
    <main className="shell archive">
      <header className="page-head">
        <span className="eyebrow">Memoria del club · socio {memberNumber(address)}</span>
        <h1>Libro de actas</h1>
        <p>
          Cada partida deja un sello. La copia completa se puede revisar durante
          los primeros treinta días; el sello permanece en el libro. Si un acta
          completa ya caducó, el resultado sigue siendo verificable con el
          sello.
        </p>
      </header>

      <div className="archive-summary">
        <div>
          <span className="eyebrow">Actas del socio</span>
          <b>{seals.length}</b>
          <small>{seals.length === 1 ? "partida sellada" : "partidas selladas"}</small>
        </div>
        <div>
          <span className="eyebrow">ELO actual</span>
          <b>{profile?.rating ?? "—"}</b>
          <small>grabado en el carné</small>
        </div>
        <div>
          <span className="eyebrow">Ventana de revisión</span>
          <b>7 días</b>
          <small>después, definitivo</small>
        </div>
      </div>

      {seals.length === 0 ? (
        <div className="archive-empty">
          <img src={`${import.meta.env.BASE_URL}pieces/wp.svg`} alt="" />
          <h2>El libro todavía está en blanco.</h2>
          <p>Juega tu primera partida y el club abrirá un asiento a tu nombre.</p>
          <button className="btn" onClick={() => onPlay(1)}>
            Jugar la primera
          </button>
        </div>
      ) : (
        <div className="acta-list">
          {seals.map((seal) => {
            const key = String(seal.id);
            const isOpen = open === key;
            const acta = actas[key];
            const check = checks[key];
            const delta = seal.rating_after - seal.rating_before;
            const reviewLeft = daysLeft(seal.review_until);
            const copyLeft = acta
              ? Math.max(
                  0,
                  30 - Math.floor((Date.now() / 1000 - Number(acta.played_at)) / 86_400),
                )
              : 0;
            const rows = acta ? sanPairs(acta.moves) : [];

            return (
              <article className={`acta-row ${isOpen ? "is-open" : ""}`} key={key}>
                <button className="acta-summary" onClick={() => void toggle(seal)}>
                  <span className={`result-chip outcome-${seal.outcome}`}>
                    {resultShort(seal.outcome)}
                  </span>
                  <span className="acta-main">
                    <b>
                      {resultLabel(seal.outcome)} contra {opponentName(seal.level)}
                    </b>
                    <small>
                      {formatDateTime(seal.played_at)} · {seal.plies} movimientos
                    </small>
                  </span>
                  <span className="acta-rating">
                    <small>
                      {seal.rating_before} → {seal.rating_after}
                    </small>
                    <em className={delta >= 0 ? "delta up" : "delta down"}>
                      {signed(delta)}
                    </em>
                  </span>
                  <span
                    className={`status-pill ${
                      seal.voided
                        ? "is-void"
                        : reviewLeft === 0
                          ? "is-final"
                          : "is-review"
                    }`}
                  >
                    {seal.voided
                      ? "Anulada"
                      : reviewLeft === 0
                        ? "Definitiva"
                        : `En revisión · ${reviewLeft} d`}
                  </span>
                  <span className="acta-caret" aria-hidden="true">
                    {isOpen ? "⌃" : "⌄"}
                  </span>
                </button>

                {isOpen && (
                  <div className="acta-detail">
                    <div className="acta-detail-grid">
                      <div className="acta-block">
                        <span className="eyebrow">Sello del acta</span>
                        <code className="seal-hash seal-hash-small">
                          {prettySeal(seal.seal)}
                        </code>
                        <button className="copy-button" onClick={() => void copy(seal)}>
                          {copied === key ? "Copiado" : "Copiar sello"}
                        </button>
                      </div>
                      <div className="acta-block">
                        <span className="eyebrow">Comprobación</span>
                        <div className="check-line">
                          <span
                            className={`check-dot ${
                              check === "ok"
                                ? "ok"
                                : check === "mismatch"
                                  ? "bad"
                                  : "wait"
                            }`}
                          />
                          <span>
                            {check === "checking" || loading === key
                              ? "Recomponiendo la partida…"
                              : check === "ok"
                                ? "El sello coincide con la partida completa."
                                : check === "mismatch"
                                  ? "El sello no coincide. No confíes en este acta."
                                  : check === "expired"
                                    ? "La copia completa ya caducó; solo queda el sello."
                                    : "Pulsa para recomponer la partida."}
                          </span>
                        </div>
                        <button
                          className="btn btn-ghost btn-small"
                          onClick={() => void verify(seal)}
                          disabled={check === "checking"}
                        >
                          {check === "checking" ? "Comprobando…" : "Verificar de nuevo"}
                        </button>
                        <button
                          className="certificate-link"
                          onClick={() => setCertificate(seal)}
                        >
                          Ver certificado →
                        </button>
                      </div>
                      <div className="acta-block">
                        <span className="eyebrow">Copia completa</span>
                        <b className="acta-quiet">
                          {acta
                            ? `Disponible ${copyLeft} ${copyLeft === 1 ? "día" : "días"} más`
                            : "Caducada"}
                        </b>
                        <small>
                          {acta
                            ? `Guardada hasta el ${formatDate(
                                Number(acta.played_at) + 30 * 86_400,
                              )}.`
                            : "Las jugadas se borraron al cerrar la ventana de treinta días. El sello sigue en el libro."}
                        </small>
                        {acta && (
                          <button
                            className="certificate-link"
                            onClick={() => download(seal, acta)}
                          >
                            Descargar acta (JSON)
                          </button>
                        )}
                      </div>
                      <div className="acta-block">
                        <span className="eyebrow">Revisión</span>
                        <b className="acta-quiet">
                          {seal.voided
                            ? "Acta anulada"
                            : reviewLeft === 0
                              ? "Resultado definitivo"
                              : `${reviewLeft} días restantes`}
                        </b>
                        <small>
                          {seal.voided
                            ? "El club revirtió el resultado."
                            : reviewLeft === 0
                              ? "Ya no se puede anular."
                              : `Hasta el ${formatDate(seal.review_until)}.`}
                        </small>
                      </div>
                    </div>

                    {rows.length > 0 ? (
                      <div className="acta-moves">
                        <div className="card-heading">
                          <span className="eyebrow">Partida completa</span>
                          <span className="moves-count">{acta?.moves.length ?? 0} movimientos</span>
                        </div>
                        <div className="acta-moves-grid">
                          {rows.map((row) => (
                            <div className="bare-move" key={row.number}>
                              <span>{row.number}.</span>
                              <b>{row.white}</b>
                              <b>{row.black ?? ""}</b>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="acta-gone">
                        Sin copia completa se conserva el sello y el resultado,
                        pero no las jugadas. Es el precio de no guardar todo para
                        siempre.
                      </p>
                    )}
                    <p className="acta-footnote">
                      {reasonLabel(seal.reason)} · {resultLabel(seal.outcome)} ·{" "}
                      {shortSeal(seal.seal)}
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {certificate && (
        <SealCertificate
          seal={certificate}
          opponent={opponentName(certificate.level)}
          member={memberLabel(address)}
          verifyState={checks[String(certificate.id)] ?? "idle"}
          onVerify={() => void verify(certificate)}
          onClose={() => setCertificate(null)}
        />
      )}

      <section className="verify-explainer">
        <div>
          <span className="eyebrow">Cómo se comprueba</span>
          <h2>La partida se puede reconstruir</h2>
          <p>
            El sello se calcula sobre la partida completa: el socio, el rival,
            la fecha, el resultado y todas las jugadas. Cualquiera puede
            recomponer esas jugadas y obtener el mismo sello. Si cambia una sola
            pieza, el sello no coincide.
          </p>
        </div>
        <div className="explainer-steps">
          <span>1. Se recupera la partida</span>
          <span>2. Se recalcula el sello</span>
          <span>3. Se compara con el libro</span>
        </div>
      </section>
    </main>
  );
}
