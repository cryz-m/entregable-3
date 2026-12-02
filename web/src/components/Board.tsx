import { FILES, pieceImage } from "../lib/chess";

type Piece = { color: "w" | "b"; type: string };

export type BoardTarget = { to: string; promotion?: string };

type BoardProps = {
  fen: string;
  selected?: string | null;
  targets?: BoardTarget[];
  lastMove?: { from: string; to: string } | null;
  checkSquare?: string | null;
  onSquareClick?: (square: string) => void;
  disabled?: boolean;
  mini?: boolean;
};

const PIECE_NAMES: Record<string, string> = {
  p: "peón",
  n: "caballo",
  b: "alfil",
  r: "torre",
  q: "dama",
  k: "rey",
};

function parseFen(fen: string): Record<string, Piece> {
  const placement = fen.split(" ")[0];
  const pieces: Record<string, Piece> = {};
  let rank = 7;
  let file = 0;
  for (const char of placement) {
    if (char === "/") {
      rank -= 1;
      file = 0;
      continue;
    }
    if (/\d/.test(char)) {
      file += Number(char);
      continue;
    }
    const color = char === char.toUpperCase() ? "w" : "b";
    const type = char.toLowerCase();
    pieces[`${FILES[file]}${rank + 1}`] = { color, type };
    file += 1;
  }
  return pieces;
}

export default function Board({
  fen,
  selected = null,
  targets = [],
  lastMove = null,
  checkSquare = null,
  onSquareClick,
  disabled = false,
  mini = false,
}: BoardProps) {
  const pieces = parseFen(fen);
  const targetMap = new Map(targets.map((target) => [target.to, target]));
  const ranks = [7, 6, 5, 4, 3, 2, 1, 0];
  const files = [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div className={`board-shell ${mini ? "board-shell-mini" : ""}`}>
      {!mini && (
        <div className="board-ranks" aria-hidden="true">
          {ranks.map((rank) => (
            <span key={rank}>{rank + 1}</span>
          ))}
        </div>
      )}
      <div
        className={`board ${mini ? "board-mini" : ""}`}
        role={mini ? "img" : "group"}
        aria-label={mini ? "Posición de ajedrez" : "Tablero de ajedrez"}
      >
        {ranks.map((rank) =>
          files.map((file) => {
            const square = `${FILES[file]}${rank + 1}`;
            const piece = pieces[square];
            const isDark = (file + rank) % 2 === 0;
            const isTarget = targetMap.has(square);
            const isCapture = isTarget && Boolean(piece);
            const classes = [
              "square",
              isDark ? "square-dark" : "square-light",
              selected === square ? "is-selected" : "",
              lastMove?.from === square || lastMove?.to === square
                ? "is-last"
                : "",
              checkSquare === square ? "is-check" : "",
              isTarget ? "is-target" : "",
              isCapture ? "is-capture" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <button
                key={square}
                className={classes}
                onClick={() => onSquareClick?.(square)}
                disabled={disabled || mini}
                aria-label={`${square}${piece ? `, ${PIECE_NAMES[piece.type]} ${piece.color === "w" ? "blanco" : "negro"}` : ""}`}
                tabIndex={mini ? -1 : 0}
              >
                {piece && (
                  <img
                    className="piece"
                    src={pieceImage(piece.color, piece.type)}
                    alt=""
                    draggable={false}
                  />
                )}
                {isTarget && !isCapture && <span className="target-dot" />}
                {isTarget && isCapture && <span className="target-ring" />}
              </button>
            );
          }),
        )}
      </div>
      {!mini && (
        <div className="board-files" aria-hidden="true">
          {files.map((file) => (
            <span key={file}>{FILES[file]}</span>
          ))}
        </div>
      )}
    </div>
  );
}
