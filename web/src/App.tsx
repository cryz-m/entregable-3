import { useCallback, useEffect, useState } from "react";
import Header from "./components/Header";
import Landing from "./components/Landing";
import Lobby from "./components/Lobby";
import GameView from "./components/GameView";
import Archive from "./components/Archive";
import Ranking from "./components/Ranking";
import {
  ClubError,
  connectWallet,
  disconnectWallet,
  ensureFunded,
  readLeaderboard,
  readProfile,
  readSeals,
  reconnectWallet,
  type LeaderRow,
  type Profile,
  type Seal,
} from "./lib/club";
import Mark from "./components/Mark";
import { DEMO, DEMO_ADDRESS } from "./config";

type View = "club" | "archive" | "ranking" | "game";

export default function App() {
  const [address, setAddress] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [seals, setSeals] = useState<Seal[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderRow[]>([]);
  const [view, setView] = useState<View>("club");
  const [level, setLevel] = useState(1);
  const [connecting, setConnecting] = useState(false);
  const [booting, setBooting] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const loadMember = useCallback(async (member: string) => {
    const [nextProfile, nextSeals, nextBoard] = await Promise.all([
      readProfile(member),
      readSeals(member),
      readLeaderboard(),
    ]);
    setProfile(nextProfile);
    setSeals(nextSeals);
    setLeaderboard(nextBoard);
  }, []);

  useEffect(() => {
    let alive = true;
    if (DEMO) {
      (async () => {
        try {
          await loadMember(DEMO_ADDRESS);
        } catch {
          // La vista de muestra sigue abierta aunque la red no responda.
        }
        if (alive) {
          setAddress(DEMO_ADDRESS);
          setBooting(false);
        }
      })();
      return () => {
        alive = false;
      };
    }
    (async () => {
      const member = await reconnectWallet();
      if (member && alive) {
        try {
          await loadMember(member);
          if (alive) setAddress(member);
        } catch {
          // Si la red no responde, la puerta queda abierta para reintentar.
        }
      }
      if (alive) setBooting(false);
    })();
    return () => {
      alive = false;
    };
  }, [loadMember]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  const connect = async () => {
    setConnecting(true);
    try {
      const member = await connectWallet();
      await ensureFunded(member);
      await loadMember(member);
      setAddress(member);
      window.localStorage.setItem("gambito.member", member);
      setView("club");
    } catch (error) {
      showToast(
        error instanceof ClubError
          ? error.message
          : "No se pudo abrir tu carné. Inténtalo de nuevo.",
      );
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = async () => {
    if (view === "game") {
      showToast("Termina o abandona la partida antes de cerrar el carné.");
      return;
    }
    await disconnectWallet();
    window.localStorage.removeItem("gambito.member");
    setAddress(null);
    setProfile(null);
    setSeals([]);
    setLeaderboard([]);
    setView("club");
  };

  const refresh = useCallback(async () => {
    if (!address) return;
    try {
      await loadMember(address);
    } catch {
      showToast("El club no pudo actualizar tu carné. Inténtalo de nuevo.");
    }
  }, [address, loadMember, showToast]);

  const navigate = (next: "club" | "archive" | "ranking") => {
    if (view === "game") {
      showToast("Termina o abandona la partida antes de moverte del club.");
      return;
    }
    setView(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const startGame = (nextLevel: number) => {
    setLevel(nextLevel);
    setView("game");
    window.scrollTo({ top: 0 });
  };

  if (booting) {
    return (
      <div className="boot-screen">
        <Mark size="large" />
        <span className="boot-line" />
        <p>Abriendo el club…</p>
      </div>
    );
  }

  return (
    <>
      <Header
        address={address}
        profile={profile}
        view={view === "game" ? "club" : view}
        connecting={connecting}
        onNavigate={navigate}
        onConnect={() => void connect()}
        onDisconnect={() => void disconnect()}
      />

      {!address ? (
        <Landing onConnect={() => void connect()} connecting={connecting} />
      ) : view === "game" ? (
        <GameView
          address={address}
          profile={profile}
          level={level}
          onExit={() => {
            setView("club");
            void refresh();
          }}
          onSealed={() => void refresh()}
          onToast={showToast}
        />
      ) : view === "archive" ? (
        <Archive
          address={address}
          seals={seals}
          profile={profile}
          onPlay={startGame}
        />
      ) : view === "ranking" ? (
        <Ranking
          address={address}
          profile={profile}
          leaderboard={leaderboard}
          onPlay={startGame}
        />
      ) : (
        <Lobby
          address={address}
          profile={profile}
          seals={seals}
          leaderboard={leaderboard}
          onPlay={startGame}
          onArchive={() => navigate("archive")}
          onRanking={() => navigate("ranking")}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <span className="toast-dot" />
          {toast}
          <button onClick={() => setToast(null)} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}
    </>
  );
}
