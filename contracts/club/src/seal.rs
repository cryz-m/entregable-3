//! Sello criptográfico del acta.
//!
//! El mismo algoritmo está implementado en TypeScript (`web/src/lib/seal.ts`).
//! Cualquiera puede reconstruir el acta completa y comprobar que su SHA-256
//! coincide con el sello guardado en el contrato.
//!
//! Bytes:
//!   "GAMBITO-ACTA-V1|"  prefijo de dominio
//!   address              StrKey ASCII del jugador
//!   "|"
//!   game_id              u64 little-endian
//!   level                u8
//!   played_at            u64 little-endian
//!   outcome              u8 (1 gana el socio, 2 gana el autómata, 3 tablas)
//!   moves_len            u32 little-endian
//!   moves                u16 little-endian cada una
//!
//! Se hashea con SHA-256 (el mismo que usa la red Stellar).

use alloc::vec::Vec;

use soroban_sdk::{Address, Bytes, BytesN, Env};

pub const MAGIC: &[u8] = b"GAMBITO-ACTA-V1|";

fn address_bytes(player: &Address) -> Vec<u8> {
    let text = player.to_string();
    let len = text.len() as usize;
    let mut buf = alloc::vec![0u8; len];
    text.copy_into_slice(&mut buf);
    buf
}

pub fn acta_hash(
    env: &Env,
    player: &Address,
    game_id: u64,
    level: u32,
    played_at: u64,
    outcome: u32,
    moves: &[u16],
) -> BytesN<32> {
    let mut bytes = Bytes::new(env);
    bytes.extend_from_slice(MAGIC);
    let who = address_bytes(player);
    bytes.extend_from_slice(&who);
    bytes.extend_from_slice(b"|");
    bytes.extend_from_slice(&game_id.to_le_bytes());
    bytes.extend_from_slice(&[level as u8]);
    bytes.extend_from_slice(&played_at.to_le_bytes());
    bytes.extend_from_slice(&[outcome as u8]);
    bytes.extend_from_slice(&(moves.len() as u32).to_le_bytes());
    for m in moves {
        bytes.extend_from_slice(&m.to_le_bytes());
    }
    env.crypto().sha256(&bytes).to_bytes()
}

/// Semilla estable para cada respuesta del autómata.
pub fn move_seed(
    env: &Env,
    player: &Address,
    game_id: u64,
    level: u32,
    human_index: u32,
) -> u64 {
    let mut bytes = Bytes::new(env);
    bytes.extend_from_slice(b"GAMBITO-SEED-V1|");
    let who = address_bytes(player);
    bytes.extend_from_slice(&who);
    bytes.extend_from_slice(b"|");
    bytes.extend_from_slice(&game_id.to_le_bytes());
    bytes.extend_from_slice(&[level as u8]);
    bytes.extend_from_slice(&human_index.to_le_bytes());
    let digest = env.crypto().sha256(&bytes).to_array();
    let mut out = [0u8; 8];
    out.copy_from_slice(&digest[..8]);
    u64::from_le_bytes(out)
}
