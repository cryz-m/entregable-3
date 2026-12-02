import { useState } from "react";
import type { Seal } from "../lib/club";
import { daysLeft, formatDate, signed } from "../lib/format";
import { prettySeal, shortSeal } from "../lib/seal";
import Modal from "./Modal";

export type VerifyState = "idle" | "checking" | "ok" | "mismatch" | "expired";

type Props = {
  seal: Seal;
  opponent: string;
  member: string;
  verifyState: VerifyState;
  onVerify: () => void;
  onClose: () => void;
  onPlayAgain?: () => void;
};

export default function SealCertificate({
  seal,
  opponent,
  member,
  verifyState,
  onVerify,
  onClose,
  onPlayAgain,
}: Props) {
  const [copied, setCopied] = useState(false);
  const delta = seal.rating_after - seal.rating_before;
  const remaining = daysLeft(seal.review_until);
  const result =
    seal.outcome === 1 ? "Victoria" : seal.outcome === 2 ? "Derrota" : "Tablas";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(seal.seal);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal onClose={onClose} wide label="Acta sellada">
      <div className="certificate">
        <span className="certificate-stamp" aria-hidden="true">
          <span>G</span>
          <small>{String(seal.id).padStart(3, "0")}</small>
        </span>

        <div className="certificate-head">
          <span className="eyebrow">Libro de actas · asiento {String(seal.id)}</span>
          <h2 className="certificate-title">Acta sellada</h2>
          <p className="certificate-sub">
            {member} contra {opponent}
          </p>
        </div>

        <div className={`certificate-result result-${seal.outcome}`}>
          <span className="result-word">{result}</span>
          <span className="result-detail">
            {seal.plies} movimientos · {formatDate(seal.played_at)}
          </span>
        </div>

        <div className="certificate-rating">
          <div>
            <small>ELO antes</small>
            <strong>{seal.rating_before}</strong>
          </div>
          <span className={delta >= 0 ? "delta up" : "delta down"}>
            {signed(delta)}
          </span>
          <div>
            <small>ELO después</small>
            <strong>{seal.rating_after}</strong>
          </div>
        </div>

        <div className="certificate-seal">
          <div className="seal-label">
            <span>Sello del acta</span>
            <button className="copy-button" onClick={copy}>
              {copied ? "Copiado" : "Copiar"}
            </button>
          </div>
          <code className="seal-hash" title={seal.seal}>
            {prettySeal(seal.seal)}
          </code>
          <p className="seal-note">
            Cualquiera puede recomponer la partida y comprobar que produce este
            sello. Si no coincide, el acta no es la que se jugó.
          </p>
        </div>

        <div className="certificate-foot">
          <div className="review-note">
            <span className={`review-dot ${remaining === 0 ? "closed" : ""}`} />
            {seal.voided ? (
              <span>Acta anulada por el club.</span>
            ) : remaining === 0 ? (
              <span>Revisión cerrada. El resultado es definitivo.</span>
            ) : (
              <span>
                En revisión {remaining} {remaining === 1 ? "día" : "días"} · hasta
                el {formatDate(seal.review_until)}
              </span>
            )}
          </div>

          <div className="verify-box">
            <div>
              <b>Comprobación de la mesa</b>
              <small>
                {verifyState === "checking" && "Comparando el sello…"}
                {verifyState === "ok" &&
                  "El sello coincide con todas las jugadas."}
                {verifyState === "mismatch" &&
                  "El sello no coincide con la partida local."}
                {verifyState === "expired" &&
                  "La copia completa del acta ya no está disponible."}
                {verifyState === "idle" &&
                  "Recomponemos la partida y comparamos el sello."}
              </small>
            </div>
            <button
              className="btn btn-ghost btn-small"
              onClick={onVerify}
              disabled={verifyState === "checking"}
            >
              {verifyState === "checking" ? "Comprobando…" : "Verificar"}
            </button>
          </div>
        </div>

        <div className="certificate-actions">
          <button className="btn" onClick={onClose}>
            Volver al club
          </button>
          {onPlayAgain && (
            <button className="btn btn-ghost" onClick={onPlayAgain}>
              Jugar otra vez
            </button>
          )}
        </div>

        <span className="certificate-serial" aria-hidden="true">
          {shortSeal(seal.seal)}
        </span>
      </div>
    </Modal>
  );
}
