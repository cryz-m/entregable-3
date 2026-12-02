# Gambito · el club de ajedrez que recuerda

Un club de ajedrez de Testnet donde juegas contra un autómata, el contrato aplica
las reglas y, al terminar, el acta completa se sella con SHA-256 dentro del
contrato. El resultado queda en revisión siete días; después, el ELO es definitivo.

**Jugar:** https://cryz-m.github.io/entregable-3/  
**Contrato (Testnet):** [`CDO25C4SH6VWI5D3RTIOGYXPVXPBYFOSUVULH2USDXKFOFND2TSGHP3K`](https://stellar.expert/explorer/testnet/contract/CDO25C4SH6VWI5D3RTIOGYXPVXPBYFOSUVULH2USDXKFOFND2TSGHP3K)  
**Red:** Stellar Testnet · **Repositorio:** https://github.com/cryz-m/entregable-3

<p align="center">
  <img src="docs/captures/landing.webp" alt="Portada de Gambito" width="900" />
</p>

## En una frase

Juegas ajedrez contra el autómata del club; el contrato reconstruye y valida la
partida completa, la sella, actualiza tu ELO y conserva el sello cuando el acta
pesada ya caducó.

## El juego

Eres las blancas. El rival es un autómata que vive en el contrato y responde con
jugadas deterministas: la interfaz no las elige ni las puede cambiar. Al final
firmas una sola vez para sellar el acta.

<p align="center">
  <img src="docs/captures/game.webp" alt="Mesa de juego" width="900" />
</p>

### Reglas que aplica el contrato

- Movimiento legal de todas las piezas, capturas, enroque corto y largo, captura
  al paso y promoción a caballo, alfil, torre o dama.
- Jaque, jaque mate, rey ahogado, regla de las 50 jugadas y material insuficiente
  (rey contra rey, rey y pieza menor contra rey, alfiles del mismo color).
- Abandono: el socio puede abandonar en cualquier momento mientras la partida
  siga viva; se registra como derrota.
- No hay reloj ni tablas por triple repetición: el club juega partidas sin prisa.
- La partida empieza siempre desde la posición inicial y el socio juega con
  blancas.

### Rivales

| Nivel | Rival | ELO | Carácter |
| --- | --- | --- | --- |
| 0 | El Novato | 800 | Elige al azar entre sus jugadas legales. |
| 1 | El Autómata | 1200 | Casi siempre captura lo más valioso; a veces se distrae. |
| 2 | El Maestro de Latón | 1500 | Captura, da jaque y evita regalar la pieza que acaba de mover. |

### Cómo se juega

1. Instala **Varial** (la cartera de Stellar, antes Freighter), crea una cuenta y
   cámbiala a Testnet. El club pide una cuenta Varial porque es la cuenta que
   firma el acta.
2. Abre https://cryz-m.github.io/entregable-3/ y pulsa **Entrar al club**. Si la
   cuenta es nueva, la aplicación la activa con saldo de prácticas para que puedas
   firmar.
3. Elige rival y mueve. La interfaz consulta al contrato la respuesta del
   autómata después de cada jugada; el contrato es quien decide.
4. Al terminar, pulsa **Sellar el acta** y firma una vez. El contrato vuelve a
   reproducir toda la partida, comprueba cada jugada y guarda el sello.
5. En **Libro de actas** puedes ver el certificado, copiar el sello y verificar
   que la partida guardada produce exactamente ese sello.
6. Durante siete días el club puede revisar el acta. Pasado ese plazo, el
   resultado y el cambio de ELO ya no se pueden revertir.

### Todo disfrazado

La interfaz habla de carné, mesa, acta, sello, libro, revisión y ELO. No aparecen
las palabras blockchain, hash, wallet, transacción, XLM ni Testnet. El único
término que se conserva es **Varial**, porque la cuenta que firma es una cuenta
Varial y el requisito lo pedía. El pie lo aclara sin tecnicismos: «temporada de
prácticas, sin dinero real».

## Cómo se usa el TTL

El TTL es una decisión de producto, no un adorno: separa lo que debe durar de lo
que solo hace falta durante la revisión.

| Dato | Almacenamiento | TTL escrito | Umbral de renovación | Por qué |
| --- | --- | --- | --- | --- |
| Configuración del club (admin, ventana) | instancia | 150 días (2 592 000 ledgers) | 140 días | Cambia poco, pero debe seguir viva para poder revisar; se renueva en cada escritura. |
| Perfil y ELO | persistente | 150 días | 140 días | El ELO debe sobrevivir; cada partida nueva lo renueva. |
| Sello del acta (32 bytes + resultado + fechas + ratings) | persistente | 150 días | 140 días | Es la prueba pequeña y definitiva; cada sello nace con 150 días y el perfil se renueva al jugar. |
| Índice `seals_of` y contador `next_game` | persistente | 150 días | 140 días | Sostienen el libro y los identificadores. |
| Acta completa (todas las jugadas) | **temporal** | 30 días (518 400 ledgers) | 25 días | Es el dato pesado y solo hace falta durante la revisión y la verificación. Se borra sola: no paga alquiler para siempre. |
| Partida abandonada antes de sellar | no se guarda | — | — | Si el socio se va, no hay nada que conservar. |

Constantes en `contracts/club/src/lib.rs`:

```rust
const LEDGERS_PER_DAY: u32 = 17_280;        // 5 s por ledger
const ACTA_TTL: u32 = 30 * LEDGERS_PER_DAY; // 518 400
const ACTA_THRESHOLD: u32 = 25 * LEDGERS_PER_DAY;
const STATE_TTL: u32 = 150 * LEDGERS_PER_DAY; // 2 592 000
const STATE_THRESHOLD: u32 = 140 * LEDGERS_PER_DAY;
const REVIEW_SECONDS: u64 = 7 * 24 * 60 * 60;
```

### La ventana de siete días

`submit_game` guarda `review_until = played_at + 604 800`. Mientras el reloj no
pase ese instante, el administrador puede llamar a `void_game`: revierte el ELO,
marca el sello como anulado y borra el acta temporal. Después de esa fecha, la
llamada falla por tiempo aunque el acta siga existiendo. El cambio de ELO es
permanente.

La copia completa se conserva **30 días**, más que los siete de revisión, para
que cualquiera pueda descargarla y verificarla con margen. Cuando el acta temporal
expira, el sello persistente sigue en el libro: el resultado ya no se puede
cambiar, y las jugadas ya no se pueden recuperar del contrato. Es el intercambio
deliberado entre verificabilidad y coste.

### Por qué estas duraciones

- **Temporal para el acta completa:** una partida puede tener hasta 200 jugadas
  del socio (400 movimientos con las respuestas del autómata) y no necesita vivir
  para siempre. Guardarla en temporal abarata el alquiler y evita que el estado
  crezca sin límite.
- **Persistente para el sello y el ELO:** son pequeños, son la prueba que importa
  y deben sobrevivir a la ventana de revisión.
- **150 días, no «infinito»:** es el máximo prudente de la red de pruebas
  (~180 días). No se promete eternidad; se promete que el resultado no se puede
  revertir después de la revisión y que cada partida nueva renueva el estado. En
  una red real se renovaría con actividad o se restauraría desde el archivo.
- **Renovación al escribir:** `extend_ttl(threshold, extend_to)` se ejecuta al
  crear o actualizar perfiles, sellos, índice, contador e instancia. Las lecturas
  no renuevan el TTL (una simulación no persiste), así que el estado se mantiene
  vivo con el uso normal del club. Un sello antiguo que no reciba actividad
  durante 150 días puede archivar su entrada pequeña; el perfil y el índice sí se
  renuevan con cada partida nueva. Por eso el acta completa se puede descargar en
  JSON durante sus 30 días: el sello y el archivo fuera de la cadena permiten
  verificar incluso después.

## El sello: hashear la partida completa

El sello no hashea solo el resultado: hashea la partida entera, incluidas las
respuestas del autómata, más los metadatos que permiten reconstruirla. La receta
está implementada dos veces, en Rust (`contracts/club/src/seal.rs`) y en
TypeScript (`web/src/lib/seal.ts`), y produce los mismos bytes.

```
"GAMBITO-ACTA-V1|"          prefijo de dominio
<strkey del socio>          ASCII, 56 caracteres
"|"
<id de la partida>          u64 little-endian
<nivel>                     u8
<played_at>                 u64 little-endian (timestamp del ledger)
<outcome>                   u8: 1 gana el socio, 2 gana el autómata, 3 tablas
<número de movimientos>     u32 little-endian
<movimiento>...             u16 little-endian: origen (6) | destino (6) | promoción (3)
```

El contrato reproduce la partida desde la posición inicial: valida cada jugada
del socio y genera la respuesta del autómata con una semilla estable. Con el acta
completa calcula `SHA-256` y la guarda como `BytesN<32>` (64 caracteres hex).

Ejemplo real, partida 1 del despliegue:

```
socio:    GB23RDFFY76LU76LPZR6AVTAV44UHIEXJSXUYJ4FQSBFQ6P3FOIBM3ZW
id:       1
nivel:    1
jugadas:  [1804, 2868]   (e2-e4, e7-e6)
sello:    1da29ef91ee19830c3e9bc7dfc8f0c3c99a05144a4cdc85d19fe4f96f23e29f8
```

Ese mismo sello lo produjo el contrato en la cadena y un script independiente con
la receta de TypeScript: **MATCH**. La interfaz lo repite en **Libro de actas →
Verificar**: recupera el acta, recalcula el sello y lo compara con el guardado.

<p align="center">
  <img src="docs/captures/archive.webp" alt="Libro de actas con verificación" width="900" />
</p>

### Verificar por tu cuenta

- En la interfaz: abre el acta y pulsa **Verificar de nuevo**. El resultado
  muestra si el sello coincide.
- Desde el contrato: `stellar contract invoke --id <CID> --network testnet -- acta --id <ID>`
  devuelve las jugadas mientras el acta temporal siga viva; `seal --id <ID>`
  devuelve el sello y el resultado para siempre.
- La receta está en `web/src/lib/seal.ts` y en `contracts/club/src/seal.rs`; no
  hay dependencias ocultas.
- Verificador independiente, sin dependencias ni red:

```bash
node scripts/verify-seal.mjs docs/acta-3.json
# Socio: GB23… · Partida 3 · 85 movimientos
# Sello válido: el acta produce exactamente el sello del archivo.
```

  `docs/acta-3.json` es el acta real de la victoria de 85 movimientos descargada
  desde el libro. El script recalcula el sello y falla si cambia un solo byte.

## El autómata y el ELO

### Respuestas que no controla el navegador

La semilla de cada respuesta es
`SHA-256("GAMBITO-SEED-V1|" + socio + "|" + id + nivel + índice)`, y de ahí sale
un `u64` que alimenta un splitmix64. El autómata ordena sus jugadas legales por
código, puntúa capturas, promociones, jaques y —en el nivel 2— la seguridad de la
pieza movida, y elige con la semilla. El contrato puede repetir esa elección en
cualquier momento.

`preview(socio, nivel, jugadas_del_socio)` devuelve la siguiente jugada del
autómata y el estado. `submit_game` vuelve a recorrer la partida desde cero,
comprueba que las jugadas del socio sean legales, regenera las del autómata y solo
entonces sella. El frontend puede mostrar la partida, pero no puede inventar las
jugadas negras.

### ELO

- Empieza en 1000; mínimo 100.
- K = 32.
- Se calcula con una tabla entera de `1 / (1 + 10^(dif/400))` en pasos de 100 y
  interpolación lineal; nada de coma flotante en el contrato.
- Los rivales tienen ELO fijo: 800, 1200 y 1500. Ganar al Maestro vale más que
  ganar al Novato; perder contra el Novato cuesta más.
- `rating_before` y `rating_after` quedan dentro del sello para que el cambio sea
  auditable.

## Arquitectura

```
contracts/club/
  src/lib.rs        almacenamiento, TTL, API pública, ELO, revisión
  src/chess.rs      motor de ajedrez y detección de mate/ahogado/tablas
  src/bot.rs        autómata determinista por nivel
  src/elo.rs        tabla de expectativa y variación entera
  src/seal.rs       receta SHA-256 y semilla
  src/test.rs       20 pruebas de reglas, contrato y sello
web/
  src/lib/club.ts   lectura/escritura Soroban, Varial, fondeo de prácticas
  src/lib/seal.ts   misma receta de sello en TypeScript
  src/lib/chess.ts  codificación de jugadas y notación española
  src/App.tsx       sesión, vistas y estado del club
  src/components/   portada, tablero, mesa, libro, certificado, ranking
scripts/            publicación en gh-pages y verificador independiente
docs/captures/      capturas del README
```

### API del contrato

| Función | Tipo | Qué hace |
| --- | --- | --- |
| `initialize(admin)` | escritura | Fija el administrador y la ventana de revisión. Una sola vez. |
| `config()` | lectura | Devuelve admin, `review_seconds` y fecha de apertura. |
| `bot_rating(level)` | lectura | ELO del rival (800, 1200, 1500). |
| `profile(player)` | lectura | ELO, partidas, victorias, tablas, derrotas y fechas. |
| `leaderboard()` | lectura | Hasta cinco socios por ELO. |
| `seals_of(player)` | lectura | Últimos 20 ids de actas del socio. |
| `seal(id)` / `acta(id)` | lectura | Sello permanente / acta completa temporal. |
| `preview(player, level, human_moves)` | lectura | Siguiente jugada del autómata y estado. |
| `submit_game(player, level, human_moves, resign)` | escritura | Reproduce, valida, sella y actualiza ELO. Requiere la firma del socio. |
| `void_game(admin, id)` | escritura | Anula y revierte el ELO, solo dentro de la ventana y con el acta viva. |

Estados de `preview.status`: `0` en curso, `1` gana el socio, `2` gana el
autómata, `3` tablas por 50 jugadas, `4` ahogado, `5` material insuficiente.
`outcome`: `1` victoria, `2` derrota, `3` tablas. `reason`: `1` jaque mate,
`2` ahogado, `3` 50 jugadas, `4` material, `5` abandono.

## Desarrollo

### Requisitos

- Rust y `wasm32v1-none`.
- Stellar CLI 25.2 o superior (probado con 30.0.1).
- Node 22 o superior.

### Contrato

```bash
cargo test
stellar contract build
```

El wasm queda en `target/wasm32v1-none/release/club_contract.wasm`.

### Interfaz

```bash
cd web
npm ci
npm run dev
# http://localhost:5173/entregable-3/
```

El contrato se configura con `VITE_CONTRACT_ID` (por defecto usa el de Testnet ya
desplegado en `web/.env.production`). Para apuntar a otro:

```bash
VITE_CONTRACT_ID=C... npm run dev
```

### Despliegue

```bash
stellar keys generate club-admin --network testnet --fund
stellar contract build
CID=$(stellar contract deploy \
  --wasm target/wasm32v1-none/release/club_contract.wasm \
  --source club-admin --network testnet)
stellar contract invoke --id "$CID" --source club-admin --network testnet -- \
  initialize --admin "$(stellar keys address club-admin)"
```

La web se publica en GitHub Pages desde la rama `gh-pages` con
`scripts/deploy-web.sh`: construye `web/dist`, copia el resultado a una rama
huérfana y la empuja. GitHub Pages sirve esa rama en
https://cryz-m.github.io/entregable-3/.

## Evidencia del despliegue

| Qué | Enlace / valor |
| --- | --- |
| Contrato | `CDO25C4SH6VWI5D3RTIOGYXPVXPBYFOSUVULH2USDXKFOFND2TSGHP3K` |
| Explorador | https://stellar.expert/explorer/testnet/contract/CDO25C4SH6VWI5D3RTIOGYXPVXPBYFOSUVULH2USDXKFOFND2TSGHP3K |
| Despliegue | [`55b4350b…`](https://stellar.expert/explorer/testnet/tx/55b4350b4cb3e9aee0d606efb408f5e51bad456e66091947a910627c11ad5195) |
| Inicialización | [`eb3a8fda…`](https://stellar.expert/explorer/testnet/tx/eb3a8fda75206144023ea296ecd307d84a17cdef399000bdb8dd947ef9dbee94) |
| Partida 1 (derrota por abandono) | [`9c49fe96…`](https://stellar.expert/explorer/testnet/tx/9c49fe96d90deca2ded66c327e4c85c546066d59ff2521f78d88413b867bd575) · sello `1da29ef9…` |
| Partida 3 (victoria, 85 movimientos) | [`12aa5a8c…`](https://stellar.expert/explorer/testnet/tx/12aa5a8cf3e16928ff07f95cf244694b2efc71595244267ceffb25d13e69c5ae) · sello `dc5de2211063b6333e6c8281161d1c6e0b0aa77ed07e17b6f5ad2372d325839c` |
| Cuenta de muestra | `GB23RDFFY76LU76LPZR6AVTAV44UHIEXJSXUYJ4FQSBFQ6P3FOIBM3ZW` (ELO 977, 3 actas) |

<p align="center">
  <img src="docs/captures/certificate.webp" alt="Certificado del acta" width="560" />
</p>

### Pruebas ejecutadas

- `cargo test`: 20 pruebas de reglas y contrato, incluidas mate del loco,
  enroque a través de jaque, captura al paso, promoción, ahogado, material
  insuficiente, 50 jugadas, determinismo del autómata, ELO, abandono, anulación
  dentro de la ventana y rechazo fuera de ella, y el índice que conserva las
  últimas 20 actas por socio.
- Reconstrucción exacta de la partida 3 en Rust: el contrato reproduce las 85
  jugadas, obtiene el mismo sello `dc5de221…` y el mismo ELO. También se fija el
  sello de la partida 1, que coincide byte a byte con el cálculo de TypeScript.
- Verificación cruzada del sello entre Rust y TypeScript con la partida 1.
- Partida completa contra el Novato jugada contra el contrato desplegado: 85
  movimientos, jaque mate, ELO 969 → 977, sello verificado después en el
  navegador contra el acta guardada.

## Decisiones y límites

- **Testnet y cuenta Varial.** El requisito pedía una cuenta Varial; el club no
  pide dinero real. La aplicación activa cuentas nuevas con saldo de prácticas.
- **El humano juega blancas.** Es una decisión de producto para que el tutorial y
  el autómata sean claros. El contrato no impide añadir otros colores en el
  futuro.
- **El estado persistente no es infinito.** 150 días es el máximo prudente de la
  red de pruebas; cada partida renueva el perfil, el índice y el sello nuevo. El
  resultado es definitivo después de la revisión, y el sello está pensado para
  renovarse con actividad o restaurarse desde el archivo. Las actas completas se
  pueden descargar en JSON mientras viven, para conservar la prueba completa.
- **La copia completa caduca a los 30 días.** Es intencional: la ventana de
  revisión es de 7 días y el acta pesada no debe quedarse para siempre. El sello
  permite comprobar el resultado; las jugadas se archivan fuera de la cadena si
  alguien las necesita.
- **La anulación no tiene interfaz de jugador.** `void_game` existe para el
  administrador del club; la web pública no expone ese poder.
- **Sin reloj, sin triple repetición.** El club es clásico y sin prisa. El
  contrato implementa mate, ahogado, 50 jugadas y material insuficiente.

## Créditos

- Piezas de ajedrez: [Cburnett](https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces), CC BY-SA 3.0.
- Tipografías: Fraunces, Instrument Sans e IBM Plex Mono (SIL Open Font License).
- [Stellar SDK](https://github.com/stellar/js-stellar-sdk) y [Varial SDK](https://docs.varialwallet.com).
- Motor de ajedrez y contrato: implementación propia, sin motores externos.

El historial de `main` está construido en commits pequeños: contrato, pruebas,
interfaz, despliegue y documentación. La fecha del primer commit es la del inicio
del proyecto.

El código se distribuye bajo licencia MIT; las piezas y tipografías conservan sus
licencias originales. Ver `NOTICE.md`.
