#!/usr/bin/env node
/**
 * Verificador independiente de actas de Gambito.
 *
 * Uso:
 *   node scripts/verify-seal.mjs docs/acta-3.json
 *
 * El JSON es el que se descarga desde "Libro de actas → Descargar acta".
 * No necesita red, claves ni este repositorio: solo Node y el archivo.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("Uso: node scripts/verify-seal.mjs <acta.json>");
  process.exit(2);
}

const data = JSON.parse(readFileSync(file, "utf8"));
const required = ["player", "id", "level", "played_at", "outcome", "moves", "seal"];
for (const field of required) {
  if (!(field in data)) {
    console.error(`Falta el campo "${field}" en el acta.`);
    process.exit(2);
  }
}
if (!Array.isArray(data.moves)) {
  console.error("moves debe ser una lista.");
  process.exit(2);
}

const parts = [];
const text = (value) => parts.push(Buffer.from(value, "utf8"));
const u8 = (value) => parts.push(Buffer.from([value & 0xff]));
const u16 = (value) => {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value);
  parts.push(buffer);
};
const u32 = (value) => {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value);
  parts.push(buffer);
};
const u64 = (value) => {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value));
  parts.push(buffer);
};

text("GAMBITO-ACTA-V1|");
text(data.player);
text("|");
u64(data.id);
u8(data.level);
u64(data.played_at);
u8(data.outcome);
u32(data.moves.length);
for (const move of data.moves) {
  if (!Number.isInteger(move) || move < 0 || move > 0xffff) {
    console.error(`Movimiento inválido: ${move}`);
    process.exit(2);
  }
  u16(move);
}

const hash = createHash("sha256").update(Buffer.concat(parts)).digest("hex");
const expected = String(data.seal).toLowerCase();
const outcome =
  data.outcome === 1 ? "victoria" : data.outcome === 2 ? "derrota" : "tablas";

console.log(`Socio:      ${data.player}`);
console.log(`Partida:    ${data.id} · nivel ${data.level} · ${outcome}`);
console.log(`Movimientos: ${data.moves.length}`);
console.log(`Sello:      ${hash}`);

if (hash !== expected) {
  console.error(`\nNO COINCIDE. El acta dice ${expected}.`);
  process.exit(1);
}
console.log("\nSello válido: el acta produce exactamente el sello del archivo.");
