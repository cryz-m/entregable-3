import type { Profile } from "../lib/club";
import { memberLabel } from "../lib/format";
import Mark from "./Mark";

type View = "club" | "archive" | "ranking";

type HeaderProps = {
  address: string | null;
  profile: Profile | null;
  view: View;
  connecting: boolean;
  onNavigate: (view: View) => void;
  onConnect: () => void;
  onDisconnect: () => void;
};

export default function Header({
  address,
  profile,
  view,
  connecting,
  onNavigate,
  onConnect,
  onDisconnect,
}: HeaderProps) {
  return (
    <header className="topbar">
      <div className="shell topbar-inner">
        <button
          className="brand-button"
          onClick={() => onNavigate("club")}
          aria-label="Ir al club"
        >
          <Mark />
        </button>

        {address && (
          <nav className="main-nav" aria-label="Secciones del club">
            <button
              className={view === "club" ? "nav-item is-active" : "nav-item"}
              onClick={() => onNavigate("club")}
            >
              La mesa
            </button>
            <button
              className={view === "archive" ? "nav-item is-active" : "nav-item"}
              onClick={() => onNavigate("archive")}
            >
              Libro de actas
            </button>
            <button
              className={view === "ranking" ? "nav-item is-active" : "nav-item"}
              onClick={() => onNavigate("ranking")}
            >
              Clasificación
            </button>
          </nav>
        )}

        <div className="topbar-account">
          {address ? (
            <>
              <div className="account-chip">
                <span className="account-rating">
                  {profile ? profile.rating : "—"}
                </span>
                <span className="account-meta">
                  <b>{memberLabel(address)}</b>
                  <small>carné del club</small>
                </span>
              </div>
              <button className="quiet-button" onClick={onDisconnect}>
                Salir
              </button>
            </>
          ) : (
            <button
              className="btn btn-small"
              onClick={onConnect}
              disabled={connecting}
            >
              {connecting ? "Abriendo la puerta…" : "Entrar al club"}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
