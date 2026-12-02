//! El Autómata del club: un rival determinista que vive en el contrato.
//!
//! La misma semilla produce siempre la misma jugada, así que el frontend puede
//! pedir la respuesta con una lectura y el contrato puede reconstruir la
//! partida completa al sellarla. El jugador nunca puede elegir las jugadas del
//! autómata.

use alloc::vec::Vec;

use crate::chess::{self, Position};

const MATE_SCORE: i64 = 100_000;

fn value(piece: i8) -> i64 {
    match piece.abs() {
        chess::PAWN => 100,
        chess::KNIGHT => 320,
        chess::BISHOP => 330,
        chess::ROOK => 500,
        chess::QUEEN => 900,
        _ => 0,
    }
}

/// Mezclador splitmix64: barato y determinista.
fn mix(mut z: u64) -> u64 {
    z = z.wrapping_add(0x9E37_79B9_7F4A_7C15);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

fn random_index(seed: u64, len: usize) -> usize {
    (mix(seed) % len as u64) as usize
}

fn captured_value(pos: &Position, m: u16) -> i64 {
    let (from, to, _) = chess::decode(m);
    let piece = pos.board[from as usize];
    let target = pos.board[to as usize];
    if target != 0 {
        return value(target);
    }
    // Captura al paso.
    if piece.abs() == chess::PAWN && pos.ep == to as i8 && from % 8 != to % 8 {
        return value(chess::PAWN);
    }
    0
}

/// Elige la jugada del autómata. `seed` debe ser estable para la partida y el
/// número de jugada; `level` 0 = Novato, 1 = Autómata, 2 = Maestro.
pub fn choose(pos: &Position, seed: u64, level: u32) -> Option<u16> {
    let mut moves = pos.legal_moves();
    if moves.is_empty() {
        return None;
    }
    moves.sort_unstable();

    let random_pct = match level {
        0 => 100,
        1 => 16,
        _ => 5,
    };
    if (mix(seed ^ 0xA5A5_5A5A) % 100) < random_pct {
        return Some(moves[random_index(seed, moves.len())]);
    }

    let mut scored: Vec<(i64, u16)> = Vec::with_capacity(moves.len());
    for m in moves {
        let (_, to, promo) = chess::decode(m);
        let mut score = captured_value(pos, m) * 10;
        if promo > 0 {
            score += value(chess::promote_kind(promo)) * 2;
        }

        let next = pos.apply(m);
        let opponent = next.turn;
        if next.in_check(opponent) {
            // Solo comprobamos mate cuando la jugada da jaque: es barato y
            // evita generar todas las respuestas en cada candidata.
            if next.legal_moves().is_empty() {
                score += MATE_SCORE;
            } else {
                score += 25;
            }
        }

        if level >= 2 && score < MATE_SCORE {
            // No regalar la pieza recién movida al rival.
            let moving = next.board[to as usize].abs();
            if moving != chess::KING && next.attacked(to, -opponent) {
                score -= 45;
            }
        }

        scored.push((score, m));
    }

    let best = scored.iter().map(|(s, _)| *s).max().unwrap_or(0);
    let mut ties: Vec<u16> = Vec::new();
    for (score, m) in scored.iter() {
        if *score == best {
            ties.push(*m);
        }
    }
    Some(ties[random_index(seed, ties.len())])
}
