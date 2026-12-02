import { Chess, type Move } from "chess.js";

export const FILES = "abcdefgh";
const PROMO_FROM_CODE: Record<number, string> = {
  1: "n",
  2: "b",
  3: "r",
  4: "q",
};
const PROMO_TO_CODE: Record<string, number> = {
  n: 1,
  b: 2,
  r: 3,
  q: 4,
};

export function squareName(square: number): string {
  return `${FILES[square % 8]}${Math.floor(square / 8) + 1}`;
}

export function squareIndex(name: string): number {
  return name.charCodeAt(0) - 97 + (Number(name[1]) - 1) * 8;
}

/** Codificación compartida con el contrato: origen | destino | promoción. */
export function encodeMove(move: Move): number {
  const from = squareIndex(move.from);
  const to = squareIndex(move.to);
  const promo = move.promotion ? PROMO_TO_CODE[move.promotion] : 0;
  return from | (to << 6) | (promo << 12);
}

export function decodeMove(value: number): {
  from: string;
  to: string;
  promotion?: string;
} {
  return {
    from: squareName(value & 63),
    to: squareName((value >> 6) & 63),
    promotion: PROMO_FROM_CODE[(value >> 12) & 7],
  };
}

const ES_PIECE: Record<string, string> = {
  N: "C",
  B: "A",
  R: "T",
  Q: "D",
  K: "R",
};

/** Notación algebraica en español: C=caballo, A=alfil, T=torre, D=dama. */
export function sanEs(san: string): string {
  return san
    .replace(/^[NBRQK]/, (letter) => ES_PIECE[letter] ?? letter)
    .replace(/=([NBRQK])/, (_, letter: string) => `=${ES_PIECE[letter] ?? letter}`);
}

export function movesToSan(moves: number[]): string[] {
  const game = new Chess();
  const result: string[] = [];
  for (const value of moves) {
    const move = decodeMove(value);
    const applied = game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion,
    });
    if (!applied) {
      throw new Error("La partida guardada no se puede reconstruir.");
    }
    result.push(sanEs(applied.san));
  }
  return result;
}

export function pieceImage(color: "w" | "b", type: string): string {
  return `${import.meta.env.BASE_URL}pieces/${color === "w" ? "l" : "d"}${type}.svg`;
}

export function resultLabel(outcome: number): string {
  if (outcome === 1) return "Victoria";
  if (outcome === 2) return "Derrota";
  return "Tablas";
}

export function resultShort(outcome: number): string {
  if (outcome === 1) return "V";
  if (outcome === 2) return "D";
  return "T";
}

export function reasonLabel(reason: number): string {
  switch (reason) {
    case 1:
      return "Jaque mate";
    case 2:
      return "Rey ahogado";
    case 3:
      return "Regla de las 50 jugadas";
    case 4:
      return "Material insuficiente";
    case 5:
      return "Abandono";
    default:
      return "Partida";
  }
}

export function statusLabel(status: number): string {
  switch (status) {
    case 1:
      return "Victoria";
    case 2:
      return "Derrota";
    case 3:
      return "Tablas";
    case 4:
      return "Tablas por ahogado";
    case 5:
      return "Tablas por material";
    default:
      return "";
  }
}

export function statusOutcome(status: number): number {
  if (status === 1) return 1;
  if (status === 2) return 2;
  return 3;
}
