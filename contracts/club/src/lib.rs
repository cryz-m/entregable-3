#![no_std]

extern crate alloc;

use alloc::vec::Vec as AllocVec;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address,
    BytesN, Env, Vec,
};

mod bot;
mod chess;
mod elo;
mod seal;

use chess::{Position, Status};

// ---------------------------------------------------------------------------
// TTL
// ---------------------------------------------------------------------------

/// Un ledger de Stellar dura ~5 s.
const LEDGERS_PER_DAY: u32 = 17_280;

/// El acta completa (la lista de jugadas) es lo más pesado y solo hace falta
/// durante la ventana de revisión. Vive en almacenamiento temporal: se borra
/// sola y no paga alquiler para siempre. 30 días > 7 días de revisión.
const ACTA_TTL: u32 = 30 * LEDGERS_PER_DAY;
const ACTA_THRESHOLD: u32 = 25 * LEDGERS_PER_DAY;

/// Perfiles, sellos y clasificación son estado de largo plazo. Se renuevan en
/// cada partida; 150 días es el máximo prudente de la red de pruebas.
const STATE_TTL: u32 = 150 * LEDGERS_PER_DAY;
const STATE_THRESHOLD: u32 = 140 * LEDGERS_PER_DAY;

/// Ventana en la que el club puede anular un acta y revertir el ELO.
const REVIEW_SECONDS: u64 = 7 * 24 * 60 * 60;

const MIN_RATING: i32 = 100;
const START_RATING: i32 = 1000;
const MAX_HUMAN_MOVES: u32 = 200;
const MAX_SEALS_PER_PLAYER: u32 = 20;
const LEADERBOARD_SIZE: u32 = 5;

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    NextGame,
    Profile(Address),
    Seals(Address),
    Seal(u64),
    Acta(u64),
    Leaderboard,
}

#[contractevent]
pub struct SealEvent {
    #[topic]
    pub player: Address,
    pub id: u64,
    pub seal: BytesN<32>,
}

#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub admin: Address,
    pub review_seconds: u64,
    pub started_at: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct Profile {
    pub rating: i32,
    pub games: u32,
    pub wins: u32,
    pub draws: u32,
    pub losses: u32,
    pub joined_at: u64,
    pub last_played: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct SealRecord {
    pub id: u64,
    pub player: Address,
    pub level: u32,
    /// 1 = gana el socio, 2 = gana el autómata, 3 = tablas.
    pub outcome: u32,
    /// 1 = jaque mate, 2 = ahogado, 3 = 50 jugadas, 4 = material, 5 = abandono.
    pub reason: u32,
    pub rating_before: i32,
    pub rating_after: i32,
    pub plies: u32,
    pub played_at: u64,
    pub review_until: u64,
    pub seal: BytesN<32>,
    pub voided: bool,
}

#[contracttype]
#[derive(Clone)]
pub struct ActaRecord {
    pub id: u64,
    pub player: Address,
    pub level: u32,
    pub outcome: u32,
    pub reason: u32,
    pub moves: Vec<u32>,
    pub played_at: u64,
    pub review_until: u64,
    pub rating_before: i32,
    pub rating_after: i32,
    pub seal: BytesN<32>,
}

#[contracttype]
#[derive(Clone)]
pub struct Preview {
    /// La jugada que acaba de elegir el autómata, o `None` si la partida ya
    /// terminó con la jugada del socio.
    pub bot_reply: Option<u32>,
    /// 0 = en curso, 1 = gana el socio, 2 = gana el autómata,
    /// 3 = tablas por 50 jugadas, 4 = ahogado, 5 = material insuficiente.
    pub status: u32,
    pub plies: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct LeaderRow {
    pub player: Address,
    pub rating: i32,
    pub games: u32,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyInit = 1,
    NotInit = 2,
    BadLevel = 3,
    TooManyMoves = 4,
    IllegalMove = 5,
    ExtraMove = 6,
    GameNotOver = 7,
    GameAlreadyOver = 8,
    ReviewClosed = 9,
    NotAdmin = 10,
    AlreadyVoided = 11,
    MissingActa = 12,
    MissingSeal = 13,
}

// ---------------------------------------------------------------------------
// Helpers de almacenamiento y TTL
// ---------------------------------------------------------------------------

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(STATE_THRESHOLD, STATE_TTL);
}

fn bump_state(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, STATE_THRESHOLD, STATE_TTL);
}

fn bump_acta(env: &Env, key: &DataKey) {
    env.storage()
        .temporary()
        .extend_ttl(key, ACTA_THRESHOLD, ACTA_TTL);
}

fn get_config(env: &Env) -> Config {
    env.storage()
        .instance()
        .get(&DataKey::Config)
        .unwrap_or_else(|| soroban_sdk::panic_with_error!(env, Error::NotInit))
}

fn next_game_id(env: &Env) -> u64 {
    env.storage()
        .persistent()
        .get(&DataKey::NextGame)
        .unwrap_or(1u64)
}

fn bot_rating_for(level: u32) -> i32 {
    match level {
        0 => 800,
        1 => 1200,
        2 => 1500,
        _ => 1000,
    }
}

fn load_profile(env: &Env, player: &Address) -> Profile {
    env.storage()
        .persistent()
        .get(&DataKey::Profile(player.clone()))
        .unwrap_or_else(|| Profile {
            rating: START_RATING,
            games: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            joined_at: env.ledger().timestamp(),
            last_played: 0,
        })
}

fn save_profile(env: &Env, player: &Address, profile: &Profile) {
    let key = DataKey::Profile(player.clone());
    env.storage().persistent().set(&key, profile);
    bump_state(env, &key);
}

fn save_seal(env: &Env, record: &SealRecord) {
    let key = DataKey::Seal(record.id);
    env.storage().persistent().set(&key, record);
    bump_state(env, &key);
}

fn save_acta(env: &Env, record: &ActaRecord) {
    let key = DataKey::Acta(record.id);
    env.storage().temporary().set(&key, record);
    bump_acta(env, &key);
}

fn push_seal_id(env: &Env, player: &Address, id: u64) {
    let key = DataKey::Seals(player.clone());
    let mut list: Vec<u64> = env
        .storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| Vec::new(env));
    if list.len() >= MAX_SEALS_PER_PLAYER {
        let mut trimmed = Vec::new(env);
        for i in 1..list.len() {
            trimmed.push_back(list.get_unchecked(i));
        }
        list = trimmed;
    }
    list.push_back(id);
    env.storage().persistent().set(&key, &list);
    bump_state(env, &key);
}

fn update_leaderboard(env: &Env, player: &Address, profile: &Profile) {
    let key = DataKey::Leaderboard;
    let current: Vec<LeaderRow> = env
        .storage()
        .instance()
        .get(&key)
        .unwrap_or_else(|| Vec::new(env));
    let mut next: Vec<LeaderRow> = Vec::new(env);
    let mut inserted = false;
    for row in current.iter() {
        if &row.player == player {
            continue;
        }
        if !inserted && profile.rating > row.rating && next.len() < LEADERBOARD_SIZE {
            next.push_back(LeaderRow {
                player: player.clone(),
                rating: profile.rating,
                games: profile.games,
            });
            inserted = true;
        }
        if next.len() < LEADERBOARD_SIZE {
            next.push_back(row);
        }
    }
    if !inserted && next.len() < LEADERBOARD_SIZE {
        next.push_back(LeaderRow {
            player: player.clone(),
            rating: profile.rating,
            games: profile.games,
        });
    }
    env.storage().instance().set(&key, &next);
}

// ---------------------------------------------------------------------------
// Reconstrucción de la partida
// ---------------------------------------------------------------------------

fn status_code(status: Status) -> u32 {
    match status {
        Status::Ongoing => 0,
        Status::WhiteWins => 1,
        Status::BlackWins => 2,
        Status::DrawFifty => 3,
        Status::DrawStalemate => 4,
        Status::DrawMaterial => 5,
    }
}

fn reason_code(status: Status, resigned: bool) -> u32 {
    if resigned {
        return 5;
    }
    match status {
        Status::WhiteWins | Status::BlackWins => 1,
        Status::DrawStalemate => 2,
        Status::DrawFifty => 3,
        Status::DrawMaterial => 4,
        Status::Ongoing => 0,
    }
}

fn outcome_code(status: Status, resigned: bool) -> u32 {
    if resigned {
        return 2;
    }
    match status {
        Status::WhiteWins => 1,
        Status::BlackWins => 2,
        Status::DrawFifty | Status::DrawStalemate | Status::DrawMaterial => 3,
        Status::Ongoing => 0,
    }
}

/// Reproduce las jugadas del socio y las respuestas deterministas del
/// autómata. Devuelve la posición final, el acta completa (blancas y negras),
/// el estado y la última respuesta del autómata.
fn replay(
    env: &Env,
    player: &Address,
    game_id: u64,
    level: u32,
    human_moves: &[u16],
) -> (Position, AllocVec<u16>, Status, Option<u16>) {
    if human_moves.len() as u32 > MAX_HUMAN_MOVES {
        soroban_sdk::panic_with_error!(env, Error::TooManyMoves);
    }
    let mut pos = Position::start();
    let mut full: AllocVec<u16> = AllocVec::with_capacity(human_moves.len() * 2);
    let mut last_reply = None;

    for (i, &m) in human_moves.iter().enumerate() {
        if !pos.is_legal(m) {
            soroban_sdk::panic_with_error!(env, Error::IllegalMove);
        }
        pos = pos.apply(m);
        full.push(m);

        let status = pos.status();
        if status != Status::Ongoing {
            if i + 1 != human_moves.len() {
                soroban_sdk::panic_with_error!(env, Error::ExtraMove);
            }
            return (pos, full, status, None);
        }

        let seed = seal::move_seed(env, player, game_id, level, i as u32);
        let reply = bot::choose(&pos, seed, level)
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(env, Error::GameAlreadyOver));
        pos = pos.apply(reply);
        full.push(reply);
        last_reply = Some(reply);

        let status = pos.status();
        if status != Status::Ongoing {
            if i + 1 != human_moves.len() {
                soroban_sdk::panic_with_error!(env, Error::ExtraMove);
            }
            return (pos, full, status, last_reply);
        }
    }

    (pos, full, Status::Ongoing, last_reply)
}

// ---------------------------------------------------------------------------
// Contrato
// ---------------------------------------------------------------------------

#[contract]
pub struct ClubContract;

#[contractimpl]
impl ClubContract {
    /// Una sola vez. El administrador solo puede anular actas durante la
    /// ventana de revisión.
    pub fn initialize(env: Env, admin: Address) {
        admin.require_auth();
        if env.storage().instance().has(&DataKey::Config) {
            soroban_sdk::panic_with_error!(&env, Error::AlreadyInit);
        }
        let config = Config {
            admin,
            review_seconds: REVIEW_SECONDS,
            started_at: env.ledger().timestamp(),
        };
        env.storage().instance().set(&DataKey::Config, &config);
        bump_instance(&env);
    }

    pub fn config(env: Env) -> Config {
        get_config(&env)
    }

    pub fn bot_rating(env: Env, level: u32) -> i32 {
        if level > 2 {
            soroban_sdk::panic_with_error!(&env, Error::BadLevel);
        }
        bot_rating_for(level)
    }

    pub fn profile(env: Env, player: Address) -> Profile {
        load_profile(&env, &player)
    }

    pub fn leaderboard(env: Env) -> Vec<LeaderRow> {
        env.storage()
            .instance()
            .get(&DataKey::Leaderboard)
            .unwrap_or_else(|| Vec::new(&env))
    }

    pub fn seals_of(env: Env, player: Address) -> Vec<u64> {
        env.storage()
            .persistent()
            .get(&DataKey::Seals(player))
            .unwrap_or_else(|| Vec::new(&env))
    }

    pub fn seal(env: Env, id: u64) -> Option<SealRecord> {
        env.storage().persistent().get(&DataKey::Seal(id))
    }

    pub fn acta(env: Env, id: u64) -> Option<ActaRecord> {
        env.storage().temporary().get(&DataKey::Acta(id))
    }

    /// Lectura usada por la interfaz después de cada jugada del socio: el
    /// contrato responde con la jugada del autómata y el estado del tablero.
    pub fn preview(
        env: Env,
        player: Address,
        level: u32,
        human_moves: Vec<u32>,
    ) -> Preview {
        if level > 2 {
            soroban_sdk::panic_with_error!(&env, Error::BadLevel);
        }
        let mut moves: AllocVec<u16> = AllocVec::with_capacity(human_moves.len() as usize);
        for raw in human_moves.iter() {
            if raw > u16::MAX as u32 {
                soroban_sdk::panic_with_error!(&env, Error::IllegalMove);
            }
            moves.push(raw as u16);
        }
        let game_id = next_game_id(&env);
        let (_, full, status, reply) = replay(&env, &player, game_id, level, &moves);
        Preview {
            bot_reply: reply.map(|m| m as u32),
            status: status_code(status),
            plies: full.len() as u32,
        }
    }

    /// El socio firma el acta. El contrato reconstruye la partida completa,
    /// comprueba cada jugada, calcula el ELO y guarda el sello.
    pub fn submit_game(
        env: Env,
        player: Address,
        level: u32,
        human_moves: Vec<u32>,
        resign: bool,
    ) -> SealRecord {
        player.require_auth();
        get_config(&env);
        if level > 2 {
            soroban_sdk::panic_with_error!(&env, Error::BadLevel);
        }
        let mut moves: AllocVec<u16> = AllocVec::with_capacity(human_moves.len() as usize);
        for raw in human_moves.iter() {
            if raw > u16::MAX as u32 {
                soroban_sdk::panic_with_error!(&env, Error::IllegalMove);
            }
            moves.push(raw as u16);
        }

        let id = next_game_id(&env);
        let played_at = env.ledger().timestamp();
        let (_, full, status, _) = replay(&env, &player, id, level, &moves);

        if resign {
            if status != Status::Ongoing {
                soroban_sdk::panic_with_error!(&env, Error::GameAlreadyOver);
            }
        } else if status == Status::Ongoing {
            soroban_sdk::panic_with_error!(&env, Error::GameNotOver);
        }

        let outcome = outcome_code(status, resign);
        let reason = reason_code(status, resign);
        let hash = seal::acta_hash(&env, &player, id, level, played_at, outcome, &full);

        let mut profile = load_profile(&env, &player);
        let before = profile.rating;
        let bot = bot_rating_for(level);
        let score = match outcome {
            1 => 1000,
            3 => 500,
            _ => 0,
        };
        let change = elo::delta(before as i64, bot as i64, score) as i32;
        let after = (before + change).max(MIN_RATING);

        profile.rating = after;
        profile.games += 1;
        profile.last_played = played_at;
        match outcome {
            1 => profile.wins += 1,
            3 => profile.draws += 1,
            _ => profile.losses += 1,
        }
        save_profile(&env, &player, &profile);
        update_leaderboard(&env, &player, &profile);

        let review_until = played_at + REVIEW_SECONDS;

        let mut stored_moves = Vec::new(&env);
        for m in full.iter() {
            stored_moves.push_back(*m as u32);
        }

        let record = SealRecord {
            id,
            player: player.clone(),
            level,
            outcome,
            reason,
            rating_before: before,
            rating_after: after,
            plies: full.len() as u32,
            played_at,
            review_until,
            seal: hash.clone(),
            voided: false,
        };
        save_seal(&env, &record);

        let acta = ActaRecord {
            id,
            player: player.clone(),
            level,
            outcome,
            reason,
            moves: stored_moves,
            played_at,
            review_until,
            rating_before: before,
            rating_after: after,
            seal: hash.clone(),
        };
        save_acta(&env, &acta);
        push_seal_id(&env, &player, id);

        env.storage().persistent().set(&DataKey::NextGame, &(id + 1));
        bump_state(&env, &DataKey::NextGame);
        bump_instance(&env);

        SealEvent {
            player: player.clone(),
            id,
            seal: hash.clone(),
        }
        .publish(&env);

        record
    }

    /// Solo el administrador y solo dentro de la ventana de revisión. Cuando
    /// el acta temporal expira o pasa la ventana, el resultado es definitivo.
    pub fn void_game(env: Env, admin: Address, id: u64) -> SealRecord {
        admin.require_auth();
        let config = get_config(&env);
        if config.admin != admin {
            soroban_sdk::panic_with_error!(&env, Error::NotAdmin);
        }
        let mut record: SealRecord = env
            .storage()
            .persistent()
            .get(&DataKey::Seal(id))
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(&env, Error::MissingSeal));
        if record.voided {
            soroban_sdk::panic_with_error!(&env, Error::AlreadyVoided);
        }
        if env.ledger().timestamp() > record.review_until {
            soroban_sdk::panic_with_error!(&env, Error::ReviewClosed);
        }
        let acta_key = DataKey::Acta(id);
        if !env.storage().temporary().has(&acta_key) {
            soroban_sdk::panic_with_error!(&env, Error::MissingActa);
        }

        let mut profile = load_profile(&env, &record.player);
        profile.rating = (record.rating_before).max(MIN_RATING);
        profile.games = profile.games.saturating_sub(1);
        match record.outcome {
            1 => profile.wins = profile.wins.saturating_sub(1),
            3 => profile.draws = profile.draws.saturating_sub(1),
            _ => profile.losses = profile.losses.saturating_sub(1),
        }
        save_profile(&env, &record.player, &profile);
        update_leaderboard(&env, &record.player, &profile);

        record.voided = true;
        save_seal(&env, &record);
        env.storage().temporary().remove(&acta_key);
        bump_instance(&env);
        record
    }
}

mod test;
