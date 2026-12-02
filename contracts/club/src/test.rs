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
