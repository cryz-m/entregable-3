const MAGIC = "GAMBITO-ACTA-V1|";

export type ActaPayload = {
  player: string;
  gameId: bigint | number;
  level: number;
  playedAt: bigint | number;
  outcome: number;
  moves: number[];
};

function pushU64(parts: Uint8Array[], value: bigint | number) {
  const buffer = new Uint8Array(8);
  new DataView(buffer.buffer).setBigUint64(0, BigInt(value), true);
  parts.push(buffer);
}

function pushU32(parts: Uint8Array[], value: number) {
  const buffer = new Uint8Array(4);
  new DataView(buffer.buffer).setUint32(0, value, true);
  parts.push(buffer);
}

function pushU16(parts: Uint8Array[], value: number) {
  const buffer = new Uint8Array(2);
  new DataView(buffer.buffer).setUint16(0, value, true);
  parts.push(buffer);
}

export function hexFromBytes(value: unknown): string {
  let bytes: Uint8Array;
  if (value instanceof Uint8Array) {
    bytes = value;
  } else if (Array.isArray(value)) {
    bytes = Uint8Array.from(value);
  } else if (value && typeof value === "object" && "data" in value) {
    bytes = Uint8Array.from((value as { data: number[] }).data);
  } else if (value && typeof value === "object") {
    const numeric = Object.values(value as Record<string, number>).filter(
      (item) => typeof item === "number",
    );
    if (numeric.length === 0) return "";
    bytes = Uint8Array.from(numeric);
  } else if (typeof value === "string") {
    return value.toLowerCase();
  } else {
    return "";
  }
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Misma receta que `contracts/club/src/seal.rs`. El acta completa incluye las
 * jugadas del socio y las respuestas del autómata, que el contrato reconstruye
 * de forma determinista.
 */
export async function computeActaHash(payload: ActaPayload): Promise<string> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [
    encoder.encode(MAGIC),
    encoder.encode(payload.player),
    encoder.encode("|"),
  ];
  pushU64(parts, payload.gameId);
  parts.push(Uint8Array.of(payload.level & 0xff));
  pushU64(parts, payload.playedAt);
  parts.push(Uint8Array.of(payload.outcome & 0xff));
  pushU32(parts, payload.moves.length);
  for (const move of payload.moves) {
    pushU16(parts, move);
  }
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return hexFromBytes(new Uint8Array(digest));
}

export function shortSeal(seal: string): string {
  if (!seal) return "—";
  return `${seal.slice(0, 8)}…${seal.slice(-8)}`;
}

export function prettySeal(seal: string): string {
  return seal
    .toUpperCase()
    .replace(/(.{8})/g, "$1 ")
    .trim();
}
