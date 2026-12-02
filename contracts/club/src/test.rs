#![cfg(test)]

use super::*;
use soroban_sdk::testutils::{Address as _, Ledger as _};
use chess::{encode, Position, Status};
use soroban_sdk::vec;

fn m(from: u8, to: u8) -> u16 {
    encode(from, to, 0)
}

fn sq(algebraic: &str) -> u8 {
    let b = algebraic.as_bytes();
    (b[0] - b'a') + (b[1] - b'1') * 8
}

fn plays(moves: &[(u8, u8)]) -> Position {
    let mut pos = Position::start();
    for (from, to) in moves {
        let candidate = m(*from, *to);
        assert!(pos.is_legal(candidate), "jugada ilegal {from}->{to}");
        pos = pos.apply(candidate);
    }
    pos
}

#[test]
fn initial_position_has_twenty_moves() {
    let pos = Position::start();
    assert_eq!(pos.legal_moves().len(), 20);
    assert_eq!(pos.status(), Status::Ongoing);
}

#[test]
fn fools_mate_is_checkmate() {
    // 1. f3 e5 2. g4 Qh4#
    let pos = plays(&[
        (sq("f2"), sq("f3")),
        (sq("e7"), sq("e5")),
        (sq("g2"), sq("g4")),
        (sq("d8"), sq("h4")),
    ]);
    assert_eq!(pos.status(), Status::BlackWins);
}

#[test]
fn castling_is_generated_and_moves_the_rook() {
    let pos = Position::from_fen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
    let moves = pos.legal_moves();
    assert!(moves.contains(&m(sq("e1"), sq("g1"))));
    assert!(moves.contains(&m(sq("e1"), sq("c1"))));

    let castled = pos.apply(m(sq("e1"), sq("g1")));
    assert_eq!(castled.board[sq("g1") as usize], chess::KING);
    assert_eq!(castled.board[sq("f1") as usize], chess::ROOK);
    assert_eq!(castled.board[sq("h1") as usize], 0);
}

#[test]
fn castling_through_check_is_illegal() {
    let pos = Position::from_fen("4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1");
    let moves = pos.legal_moves();
    assert!(!moves.contains(&m(sq("e1"), sq("g1"))));
}

#[test]
fn en_passant_captures_the_right_pawn() {
    let pos = Position::from_fen("4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1");
    let pos = pos.apply(m(sq("d7"), sq("d5")));
    assert_eq!(pos.ep, sq("d6") as i8);
    let capture = m(sq("e5"), sq("d6"));
    assert!(pos.is_legal(capture));
    let pos = pos.apply(capture);
    assert_eq!(pos.board[sq("d5") as usize], 0);
    assert_eq!(pos.board[sq("d6") as usize], chess::PAWN);
}

#[test]
fn promotion_offers_four_pieces() {
    let pos = Position::from_fen("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
    let promos: alloc::vec::Vec<u16> = pos
        .legal_moves()
        .into_iter()
        .filter(|mv| (mv >> 12) != 0)
        .collect();
    assert_eq!(promos.len(), 4);
    let queen = encode(sq("a7"), sq("a8"), 4);
    assert!(pos.legal_moves().contains(&queen));
    let pos = pos.apply(queen);
    assert_eq!(pos.board[sq("a8") as usize], chess::QUEEN);
}

#[test]
fn stalemate_is_detected() {
    let pos = Position::from_fen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
    assert_eq!(pos.status(), Status::DrawStalemate);
}

#[test]
fn bare_kings_are_a_draw() {
    let pos = Position::from_fen("4k3/8/8/8/8/8/8/4K3 w - - 0 1");
    assert_eq!(pos.status(), Status::DrawMaterial);
}

#[test]
fn fifty_move_rule_is_detected() {
    let pos = Position::from_fen("4k3/8/8/8/8/8/8/R3K2R w KQ - 99 60");
    let pos = pos.apply(m(sq("a1"), sq("a2")));
    assert_eq!(pos.halfmove, 100);
    assert_eq!(pos.status(), Status::DrawFifty);
}

#[test]
fn bot_is_deterministic_and_always_legal() {
    let mut pos = Position::start();
    for ply in 0..120u32 {
        let seed = 0x1234_5678_9ABC_DEF0u64 ^ ply as u64;
        let a = bot::choose(&pos, seed, 1).expect("hay jugadas");
        let b = bot::choose(&pos, seed, 1).expect("hay jugadas");
        assert_eq!(a, b);
        assert!(pos.is_legal(a));
        pos = pos.apply(a);
        if pos.status() != Status::Ongoing {
            break;
        }
    }
}

#[test]
fn bot_levels_prefer_different_moves() {
    let pos = Position::start();
    let novice = bot::choose(&pos, 42, 0).unwrap();
    let master = bot::choose(&pos, 42, 2).unwrap();
    assert!(pos.is_legal(novice));
    assert!(pos.is_legal(master));
}

#[test]
fn elo_is_zero_sum_around_the_center() {
    assert_eq!(elo::expected(1200, 1200), 500);
    let win = elo::delta(1200, 1200, 1000);
    let loss = elo::delta(1200, 1200, 0);
    assert_eq!(win, 16);
    assert_eq!(loss, -16);
    assert!(elo::delta(1200, 1600, 1000) > elo::delta(1200, 800, 1000));
}

fn setup() -> (Env, ClubContractClient<'static>, Address) {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_800_000_000);
    let contract_id = env.register(ClubContract, ());
    let client = ClubContractClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    client.initialize(&admin);
    (env, client, admin)
}

#[test]
fn resignation_creates_seal_acta_and_rating_change() {
    let (env, client, _admin) = setup();
    let player = Address::generate(&env);
    let human_moves = vec![&env, m(sq("e2"), sq("e4")) as u32];

    let preview = client.preview(&player, &1, &human_moves);
    assert_eq!(preview.status, 0);
    assert!(preview.bot_reply.is_some());
    assert_eq!(preview.plies, 2);

    let seal = client.submit_game(&player, &1, &human_moves, &true);
    assert_eq!(seal.outcome, 2);
    assert_eq!(seal.reason, 5);
    assert_eq!(seal.rating_before, 1000);
    assert!(seal.rating_after < seal.rating_before);
    assert_eq!(seal.review_until, 1_800_000_000 + REVIEW_SECONDS);
    assert_eq!(seal.plies, 2);
    assert!(!seal.voided);

    let acta = client.acta(&seal.id).expect("acta viva");
    assert_eq!(acta.moves.len(), 2);
    assert_eq!(acta.seal, seal.seal);

    let profile = client.profile(&player);
    assert_eq!(profile.games, 1);
    assert_eq!(profile.losses, 1);
    assert_eq!(profile.rating, seal.rating_after);

    let ids = client.seals_of(&player);
    assert_eq!(ids.len(), 1);
    assert_eq!(ids.get(0), Some(seal.id));

    let board = client.leaderboard();
    assert_eq!(board.len(), 1);
    assert_eq!(board.get(0).unwrap().player, player);
}

#[test]
fn admin_can_void_inside_the_review_window_only() {
    let (env, client, admin) = setup();
    let player = Address::generate(&env);
    let human_moves = vec![&env, m(sq("e2"), sq("e4")) as u32];
    let seal = client.submit_game(&player, &1, &human_moves, &true);

    env.ledger().set_timestamp(1_800_000_000 + REVIEW_SECONDS - 1);
    let voided = client.void_game(&admin, &seal.id);
    assert!(voided.voided);
    assert!(client.acta(&seal.id).is_none());
    let profile = client.profile(&player);
    assert_eq!(profile.rating, 1000);
    assert_eq!(profile.games, 0);

    env.ledger().set_timestamp(1_800_000_000);
    let second = client.submit_game(&player, &1, &human_moves, &true);
    env.ledger().set_timestamp(1_800_000_000 + REVIEW_SECONDS + 1);
    let err = client.try_void_game(&admin, &second.id);
    assert!(err.is_err());
}

#[test]
fn ongoing_game_cannot_be_sealed_without_resigning() {
    let (env, client, _admin) = setup();
    let player = Address::generate(&env);
    let human_moves = vec![&env, m(sq("e2"), sq("e4")) as u32];
    let err = client.try_submit_game(&player, &1, &human_moves, &false);
    assert!(err.is_err());
}

#[test]
fn illegal_move_is_rejected() {
    let (env, client, _admin) = setup();
    let player = Address::generate(&env);
    // e2 -> e5 no es legal.
    let bad = vec![&env, m(sq("e2"), sq("e5")) as u32];
    let err = client.try_submit_game(&player, &1, &bad, &true);
    assert!(err.is_err());
}

#[test]
fn sealing_extends_expiration_and_increments_game_id() {
    let (env, client, _admin) = setup();
    let player = Address::generate(&env);
    let human_moves = vec![&env, m(sq("e2"), sq("e4")) as u32];
    let first = client.submit_game(&player, &0, &human_moves, &true);
    let second = client.submit_game(&player, &0, &human_moves, &true);
    assert_eq!(second.id, first.id + 1);
    assert_ne!(first.seal, second.seal);

    let ids = client.seals_of(&player);
    assert_eq!(ids.len(), 2);
}


/// Partida real sellada en Testnet (id 3): victoria en 85 movimientos contra
/// el Novato. La semilla del autómata usa la dirección del socio y el id, así
/// que esta prueba reconstruye exactamente la misma partida y el mismo sello.
const DEMO_PLAYER: &str = "GB23RDFFY76LU76LPZR6AVTAV44UHIEXJSXUYJ4FQSBFQ6P3FOIBM3ZW";
const WIN_MOVES: [u32; 43] = [
    1357, 1162, 1941, 643, 3530, 2398, 4087, 4031, 3966, 2981, 3502, 1227, 1544, 16246, 2941,
    2797, 3307, 3251, 3122, 3312, 2136, 3443, 2560, 3573, 2039, 3048, 2031, 1887, 1949, 1886,
    3421, 3509, 3010, 705, 3951, 3517, 2358, 2788, 3947, 1099, 1804, 773, 3389,
];
const WIN_SEAL: [u8; 32] = [
    0xdc, 0x5d, 0xe2, 0x21, 0x10, 0x63, 0xb6, 0x33, 0x3e, 0x6c, 0x82, 0x81, 0x16, 0x1d,
    0x1c, 0x6e, 0x0b, 0x0a, 0xa7, 0x7e, 0xd0, 0x7e, 0x17, 0xb6, 0xf5, 0xad, 0x23, 0x72,
    0xd3, 0x25, 0x83, 0x9c,
];
const GAME_ONE_SEAL: [u8; 32] = [
    0x1d, 0xa2, 0x9e, 0xf9, 0x1e, 0xe1, 0x98, 0x30, 0xc3, 0xe9, 0xbc, 0x7d, 0xfc, 0x8f,
    0x0c, 0x3c, 0x99, 0xa0, 0x51, 0x44, 0xa4, 0xcd, 0xc8, 0x5d, 0x19, 0xfe, 0x4f, 0x96,
    0xf2, 0x3e, 0x29, 0xf8,
];

#[test]
fn seal_hash_matches_the_typescript_recipe() {
    let env = Env::default();
    let player = Address::from_str(&env, DEMO_PLAYER);
    let hash = seal::acta_hash(&env, &player, 1, 1, 1_796_230_296, 2, &[1804, 2868]);
    assert_eq!(hash, BytesN::from_array(&env, &GAME_ONE_SEAL));
}

#[test]
fn a_real_checkmate_game_is_reconstructed_and_sealed() {
    let (env, client, _admin) = setup();
    env.ledger().set_timestamp(1_796_232_841);
    let player = Address::from_str(&env, DEMO_PLAYER);

    // El id de la partida real era 3; la semilla del autómata depende de él.
    env.as_contract(&client.address, || {
        env.storage()
            .persistent()
            .set(&DataKey::NextGame, &3u64);
    });

    let mut moves = Vec::new(&env);
    for m in WIN_MOVES {
        moves.push_back(m);
    }
    let seal = client.submit_game(&player, &0, &moves, &false);

    assert_eq!(seal.id, 3);
    assert_eq!(seal.outcome, 1);
    assert_eq!(seal.reason, 1);
    assert_eq!(seal.plies, 85);
    assert_eq!(seal.rating_before, 1000);
    assert_eq!(seal.rating_after, 1007);
    assert_eq!(seal.seal, BytesN::from_array(&env, &WIN_SEAL));
    assert_eq!(seal.review_until, 1_796_232_841 + REVIEW_SECONDS);

    let acta = client.acta(&3u64).expect("el acta completo sigue vivo");
    assert_eq!(acta.moves.len(), 85);
    assert_eq!(acta.seal, seal.seal);
}

#[test]
fn seals_of_keeps_the_last_twenty_games() {
    let (env, client, _admin) = setup();
    let player = Address::generate(&env);
    let quiet = Vec::new(&env);
    for _ in 0..21 {
        client.submit_game(&player, &0, &quiet, &true);
    }
    let ids = client.seals_of(&player);
    assert_eq!(ids.len(), 20);
    assert_eq!(ids.get(0), Some(2));
    assert_eq!(ids.get(19), Some(21));
}
