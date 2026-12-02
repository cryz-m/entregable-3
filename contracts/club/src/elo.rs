//! ELO con aritmética entera: nada de coma flotante en el contrato.

const K: i64 = 32;

/// Tabla de 1 / (1 + 10^(diff/400)) * 1000, en pasos de 100 puntos.
/// diff = rating_rival - rating_jugador.
const TABLE: [i64; 17] = [
    990, 983, 969, 947, 909, 849, 760, 640, 500, 360, 240, 151, 91, 53, 31, 17, 10,
];

/// Probabilidad esperada de victoria, en milésimas (0..1000).
pub fn expected(player: i64, opponent: i64) -> i64 {
    let diff = (opponent - player).clamp(-800, 800);
    let idx = ((diff + 800) / 100) as usize;
    let rem = (diff + 800) % 100;
    if idx >= 16 {
        return TABLE[16];
    }
    // Interpolación lineal entre los dos puntos de la tabla.
    TABLE[idx] + (TABLE[idx + 1] - TABLE[idx]) * rem / 100
}

/// Variación de ELO. `score` vale 1000 (victoria), 500 (tablas) o 0 (derrota).
pub fn delta(player: i64, opponent: i64, score: i64) -> i64 {
    let e = expected(player, opponent);
    let raw = K * (score - e);
    let mut d = raw / 1000;
    // Que una partida nunca quede sin efecto por redondeo.
    if d == 0 && score != e {
        d = if score > e { 1 } else { -1 };
    }
    d
}
