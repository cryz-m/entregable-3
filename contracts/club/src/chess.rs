//! Motor de ajedrez mínimo, sin dependencias.
//!
//! Tablero de 64 casillas con a1 = 0 y h8 = 63. Las piezas blancas son
//! positivas, las negras negativas: +1 peón, +2 caballo, +3 alfil, +4 torre,
//! +5 dama, +6 rey.
//!
//! El contrato es la autoridad: el frontend solo propone jugadas y este módulo
//! decide si son legales y cuál es el resultado de la partida.

use alloc::vec::Vec;

pub const WHITE: i8 = 1;
pub const BLACK: i8 = -1;

pub const PAWN: i8 = 1;
pub const KNIGHT: i8 = 2;
pub const BISHOP: i8 = 3;
pub const ROOK: i8 = 4;
pub const QUEEN: i8 = 5;
pub const KING: i8 = 6;

const CASTLE_WK: u8 = 1;
const CASTLE_WQ: u8 = 2;
const CASTLE_BK: u8 = 4;
const CASTLE_BQ: u8 = 8;

const KNIGHT_DIRS: [(i32, i32); 8] = [
    (1, 2),
    (2, 1),
    (2, -1),
    (1, -2),
    (-1, -2),
    (-2, -1),
    (-2, 1),
    (-1, 2),
];
const KING_DIRS: [(i32, i32); 8] = [
    (1, 0),
    (1, 1),
    (0, 1),
    (-1, 1),
    (-1, 0),
    (-1, -1),
    (0, -1),
    (1, -1),
];
const ROOK_DIRS: [(i32, i32); 4] = [(1, 0), (-1, 0), (0, 1), (0, -1)];
const BISHOP_DIRS: [(i32, i32); 4] = [(1, 1), (1, -1), (-1, 1), (-1, -1)];

/// Una jugada se codifica en 16 bits: origen (6) | destino (6) | promoción (3).
/// Promoción: 0 = ninguna, 1 = caballo, 2 = alfil, 3 = torre, 4 = dama.
pub fn encode(from: u8, to: u8, promo: u8) -> u16 {
    (from as u16) | ((to as u16) << 6) | ((promo as u16) << 12)
}

pub fn decode(m: u16) -> (u8, u8, u8) {
    ((m & 63) as u8, ((m >> 6) & 63) as u8, ((m >> 12) & 7) as u8)
}

pub fn promote_kind(code: u8) -> i8 {
    match code {
        1 => KNIGHT,
        2 => BISHOP,
        3 => ROOK,
        4 => QUEEN,
        _ => 0,
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Position {
    pub board: [i8; 64],
    pub turn: i8,
    pub castling: u8,
    pub ep: i8,
    pub halfmove: u32,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Status {
    Ongoing,
    /// Las blancas dieron jaque mate.
    WhiteWins,
    /// Las negras dieron jaque mate.
    BlackWins,
    DrawFifty,
    DrawStalemate,
    DrawMaterial,
}

fn color_of(piece: i8) -> i8 {
    if piece > 0 {
        WHITE
    } else if piece < 0 {
        BLACK
    } else {
        0
    }
}

fn kind_of(piece: i8) -> i8 {
    if piece < 0 {
        -piece
    } else {
        piece
    }
}

fn sq(file: i32, rank: i32) -> Option<u8> {
    if (0..8).contains(&file) && (0..8).contains(&rank) {
        Some((rank * 8 + file) as u8)
    } else {
        None
    }
}

impl Position {
    pub fn start() -> Self {
        let mut board = [0i8; 64];
        let back = [
            ROOK, KNIGHT, BISHOP, QUEEN, KING, BISHOP, KNIGHT, ROOK,
        ];
        for file in 0..8 {
            board[file] = back[file];
            board[8 + file] = PAWN;
            board[48 + file] = -PAWN;
            board[56 + file] = -back[file];
        }
        Position {
            board,
            turn: WHITE,
            castling: CASTLE_WK | CASTLE_WQ | CASTLE_BK | CASTLE_BQ,
            ep: -1,
            halfmove: 0,
        }
    }

    /// Solo para pruebas: carga una posición FEN sin validarla.
    pub fn from_fen(fen: &str) -> Self {
        let mut parts = fen.split_whitespace();
        let placement = parts.next().expect("FEN sin tablero");
        let turn = match parts.next().unwrap_or("w") {
            "b" => BLACK,
            _ => WHITE,
        };
        let castling_str = parts.next().unwrap_or("-");
        let ep_str = parts.next().unwrap_or("-");
        let halfmove: u32 = parts.next().unwrap_or("0").parse().unwrap_or(0);

        let mut board = [0i8; 64];
        let mut rank = 7i32;
        let mut file = 0i32;
        for ch in placement.chars() {
            if ch == '/' {
                rank -= 1;
                file = 0;
                continue;
            }
            if let Some(digit) = ch.to_digit(10) {
                file += digit as i32;
                continue;
            }
            let kind = match ch.to_ascii_lowercase() {
                'p' => PAWN,
                'n' => KNIGHT,
                'b' => BISHOP,
                'r' => ROOK,
                'q' => QUEEN,
                'k' => KING,
                _ => continue,
            };
            let piece = if ch.is_ascii_uppercase() { kind } else { -kind };
            if let Some(s) = sq(file, rank) {
                board[s as usize] = piece;
            }
            file += 1;
        }

        let mut castling = 0u8;
        if castling_str.contains('K') {
            castling |= CASTLE_WK;
        }
        if castling_str.contains('Q') {
            castling |= CASTLE_WQ;
        }
        if castling_str.contains('k') {
            castling |= CASTLE_BK;
        }
        if castling_str.contains('q') {
            castling |= CASTLE_BQ;
        }

        let ep = if ep_str == "-" {
            -1
        } else {
            let bytes = ep_str.as_bytes();
            let file = (bytes[0] - b'a') as i32;
            let rank = (bytes[1] - b'1') as i32;
            sq(file, rank).map(|s| s as i8).unwrap_or(-1)
        };

        Position {
            board,
            turn,
            castling,
            ep,
            halfmove,
        }
    }

    pub fn king_square(&self, color: i8) -> Option<u8> {
        for s in 0..64 {
            if self.board[s] == KING * color {
                return Some(s as u8);
            }
        }
        None
    }

    /// ¿La casilla `target` está atacada por alguna pieza del bando `by`?
    pub fn attacked(&self, target: u8, by: i8) -> bool {
        let tf = (target % 8) as i32;
        let tr = (target / 8) as i32;

        // Peones: el atacante blanco está una fila por debajo del objetivo.
        let pawn_rank = tr - by as i32;
        for df in [-1, 1] {
            if let Some(s) = sq(tf + df, pawn_rank) {
                if self.board[s as usize] == PAWN * by {
                    return true;
                }
            }
        }

        for (df, dr) in KNIGHT_DIRS {
            if let Some(s) = sq(tf + df, tr + dr) {
                if self.board[s as usize] == KNIGHT * by {
                    return true;
                }
            }
        }

        for (df, dr) in KING_DIRS {
            if let Some(s) = sq(tf + df, tr + dr) {
                if self.board[s as usize] == KING * by {
                    return true;
                }
            }
        }

        for &(df, dr) in ROOK_DIRS.iter().chain(BISHOP_DIRS.iter()) {
            let mut f = tf + df;
            let mut r = tr + dr;
            while let Some(s) = sq(f, r) {
                let piece = self.board[s as usize];
                if piece != 0 {
                    let kind = kind_of(piece);
                    let rook_line = df == 0 || dr == 0;
                    if color_of(piece) == by
                        && (kind == QUEEN
                            || (rook_line && kind == ROOK)
                            || (!rook_line && kind == BISHOP))
                    {
                        return true;
                    }
                    break;
                }
                f += df;
                r += dr;
            }
        }

        false
    }

    pub fn in_check(&self, color: i8) -> bool {
        match self.king_square(color) {
            Some(k) => self.attacked(k, -color),
            None => false,
        }
    }

    fn push_move(out: &mut Vec<u16>, from: u8, to: u8) {
        out.push(encode(from, to, 0));
    }

    fn push_pawn_moves(out: &mut Vec<u16>, from: u8, to: u8, promo_rank: i32) {
        if (to / 8) as i32 == promo_rank {
            for promo in 1..=4 {
                out.push(encode(from, to, promo));
            }
        } else {
            Self::push_move(out, from, to);
        }
    }

    pub fn pseudo_moves(&self) -> Vec<u16> {
        let mut out = Vec::with_capacity(48);
        let color = self.turn;
        for from in 0..64u8 {
            let piece = self.board[from as usize];
            if color_of(piece) != color {
                continue;
            }
            let f = (from % 8) as i32;
            let r = (from / 8) as i32;
            match kind_of(piece) {
                PAWN => {
                    let dir = if color == WHITE { 8 } else { -8 };
                    let start_rank = if color == WHITE { 1 } else { 6 };
                    let promo_rank = if color == WHITE { 7 } else { 0 };
                    let one = from as i32 + dir;
                    if (0..64).contains(&one) && self.board[one as usize] == 0 {
                        Self::push_pawn_moves(
                            &mut out,
                            from,
                            one as u8,
                            promo_rank,
                        );
                        if r == start_rank {
                            let two = one + dir;
                            if (0..64).contains(&two) && self.board[two as usize] == 0 {
                                Self::push_move(&mut out, from, two as u8);
                            }
                        }
                    }
                    for df in [-1, 1] {
                        if let Some(to) = sq(f + df, r + color as i32) {
                            let target = self.board[to as usize];
                            let is_enemy = target != 0 && color_of(target) != color;
                            let is_ep = self.ep == to as i8;
                            if is_enemy || is_ep {
                                Self::push_pawn_moves(&mut out, from, to, promo_rank);
                            }
                        }
                    }
                }
                KNIGHT => {
                    for (df, dr) in KNIGHT_DIRS {
                        if let Some(to) = sq(f + df, r + dr) {
                            let target = self.board[to as usize];
                            if color_of(target) != color {
                                Self::push_move(&mut out, from, to);
                            }
                        }
                    }
                }
                BISHOP | ROOK | QUEEN => {
                    let dirs: &[(i32, i32)] = match kind_of(piece) {
                        BISHOP => &BISHOP_DIRS,
                        ROOK => &ROOK_DIRS,
                        _ => &[
                            (1, 0),
                            (-1, 0),
                            (0, 1),
                            (0, -1),
                            (1, 1),
                            (1, -1),
                            (-1, 1),
                            (-1, -1),
                        ],
                    };
                    for (df, dr) in dirs {
                        let mut nf = f + df;
                        let mut nr = r + dr;
                        while let Some(to) = sq(nf, nr) {
                            let target = self.board[to as usize];
                            if target == 0 {
                                Self::push_move(&mut out, from, to);
                            } else {
                                if color_of(target) != color {
                                    Self::push_move(&mut out, from, to);
                                }
                                break;
                            }
                            nf += df;
                            nr += dr;
                        }
                    }
                }
                KING => {
                    for (df, dr) in KING_DIRS {
                        if let Some(to) = sq(f + df, r + dr) {
                            let target = self.board[to as usize];
                            if color_of(target) != color {
                                Self::push_move(&mut out, from, to);
                            }
                        }
                    }
                    // Enroques: rey y torre en su sitio, casillas libres y
                    // ni la salida, ni el paso, ni la llegada bajo ataque.
                    if color == WHITE && from == 4 {
                        if self.castling & CASTLE_WK != 0
                            && self.board[5] == 0
                            && self.board[6] == 0
                            && self.board[7] == ROOK
                            && !self.attacked(4, BLACK)
                            && !self.attacked(5, BLACK)
                            && !self.attacked(6, BLACK)
                        {
                            Self::push_move(&mut out, 4, 6);
                        }
                        if self.castling & CASTLE_WQ != 0
                            && self.board[3] == 0
                            && self.board[2] == 0
                            && self.board[1] == 0
                            && self.board[0] == ROOK
                            && !self.attacked(4, BLACK)
                            && !self.attacked(3, BLACK)
                            && !self.attacked(2, BLACK)
                        {
                            Self::push_move(&mut out, 4, 2);
                        }
                    }
                    if color == BLACK && from == 60 {
                        if self.castling & CASTLE_BK != 0
                            && self.board[61] == 0
                            && self.board[62] == 0
                            && self.board[63] == -ROOK
                            && !self.attacked(60, WHITE)
                            && !self.attacked(61, WHITE)
                            && !self.attacked(62, WHITE)
                        {
                            Self::push_move(&mut out, 60, 62);
                        }
                        if self.castling & CASTLE_BQ != 0
                            && self.board[59] == 0
                            && self.board[58] == 0
                            && self.board[57] == 0
                            && self.board[56] == -ROOK
                            && !self.attacked(60, WHITE)
                            && !self.attacked(59, WHITE)
                            && !self.attacked(58, WHITE)
                        {
                            Self::push_move(&mut out, 60, 58);
                        }
                    }
                }
                _ => {}
            }
        }
        out
    }

    /// Aplica una jugada sin comprobar si es legal. El llamador garantiza que
    /// la jugada viene de `pseudo_moves`/`legal_moves`.
    pub fn apply(&self, m: u16) -> Position {
        let (from, to, promo) = decode(m);
        let mut next = *self;
        let piece = next.board[from as usize];
        let color = color_of(piece);
        let kind = kind_of(piece);
        let captured = next.board[to as usize];

        // Captura al paso: el peón capturado no está en la casilla destino.
        if kind == PAWN && self.ep == to as i8 && captured == 0 && from % 8 != to % 8 {
            let captured_sq = (to as i32 - 8 * color as i32) as usize;
            next.board[captured_sq] = 0;
        }

        next.board[from as usize] = 0;
        next.board[to as usize] = if promo > 0 && kind == PAWN {
            promote_kind(promo) * color
        } else {
            piece
        };

        if kind == KING && (from as i32 - to as i32).abs() == 2 {
            let (rook_from, rook_to) = match to {
                6 => (7, 5),
                2 => (0, 3),
                62 => (63, 61),
                58 => (56, 59),
                _ => (0, 0),
            };
            if rook_from != 0 || rook_to != 0 {
                next.board[rook_to] = next.board[rook_from];
                next.board[rook_from] = 0;
            }
        }

        if kind == KING {
            next.castling &= if color == WHITE {
                !(CASTLE_WK | CASTLE_WQ)
            } else {
                !(CASTLE_BK | CASTLE_BQ)
            };
        }
        match from {
            0 => next.castling &= !CASTLE_WQ,
            7 => next.castling &= !CASTLE_WK,
            56 => next.castling &= !CASTLE_BQ,
            63 => next.castling &= !CASTLE_BK,
            _ => {}
        }
        match to {
            0 => next.castling &= !CASTLE_WQ,
            7 => next.castling &= !CASTLE_WK,
            56 => next.castling &= !CASTLE_BQ,
            63 => next.castling &= !CASTLE_BK,
            _ => {}
        }

        next.ep = if kind == PAWN && (from as i32 - to as i32).abs() == 16 {
            ((from as i32 + to as i32) / 2) as i8
        } else {
            -1
        };

        if kind == PAWN || captured != 0 || (self.ep == to as i8 && kind == PAWN) {
            next.halfmove = 0;
        } else {
            next.halfmove = self.halfmove + 1;
        }

        next.turn = -color;
        next
    }

    pub fn legal_moves(&self) -> Vec<u16> {
        let mut out = Vec::with_capacity(48);
        let mover = self.turn;
        for m in self.pseudo_moves() {
            let next = self.apply(m);
            if let Some(king) = next.king_square(mover) {
                if !next.attacked(king, -mover) {
                    out.push(m);
                }
            }
        }
        out
    }

    pub fn is_legal(&self, m: u16) -> bool {
        self.legal_moves().contains(&m)
    }

    fn insufficient_material(&self) -> bool {
        let mut knights = 0;
        let mut bishops = 0;
        let mut bishop_colors = 0u8;
        for s in 0..64 {
            let piece = self.board[s];
            match kind_of(piece) {
                PAWN | ROOK | QUEEN => return false,
                KNIGHT => knights += 1,
                BISHOP => {
                    bishops += 1;
                    let color = (s % 8 + s / 8) % 2;
                    bishop_colors |= 1 << color;
                }
                _ => {}
            }
        }
        if knights + bishops <= 1 {
            return true;
        }
        knights == 0 && bishops > 0 && bishop_colors.count_ones() == 1
    }

    pub fn status(&self) -> Status {
        if self.legal_moves().is_empty() {
            if self.in_check(self.turn) {
                return if self.turn == WHITE {
                    Status::BlackWins
                } else {
                    Status::WhiteWins
                };
            }
            return Status::DrawStalemate;
        }
        if self.halfmove >= 100 {
            return Status::DrawFifty;
        }
        if self.insufficient_material() {
            return Status::DrawMaterial;
        }
        Status::Ongoing
    }
}
