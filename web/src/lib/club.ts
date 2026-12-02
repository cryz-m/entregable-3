import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import {
  disconnect,
  isAllowed,
  isConnected,
  getAddress,
  requestAccess,
  signTransaction,
} from "@stellar/varial-sdk";
import {
  CONTRACT_ID,
  FRIENDBOT_URL,
  HORIZON_URL,
  NETWORK_PASSPHRASE,
  RPC_URL,
} from "../config";
import { hexFromBytes } from "./seal";

const server = new rpc.Server(RPC_URL);
const DUMMY_SOURCE = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

export type Profile = {
  rating: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  joined_at: bigint;
  last_played: bigint;
};

export type Seal = {
  id: bigint;
  player: string;
  level: number;
  outcome: number;
  reason: number;
  rating_before: number;
  rating_after: number;
  plies: number;
  played_at: bigint;
  review_until: bigint;
  seal: string;
  voided: boolean;
};

export type Acta = {
  id: bigint;
  player: string;
  level: number;
  outcome: number;
  reason: number;
  moves: number[];
  played_at: bigint;
  review_until: bigint;
  rating_before: number;
  rating_after: number;
  seal: string;
};

export type LeaderRow = {
  player: string;
  rating: number;
  games: number;
};

export type Preview = {
  bot_reply: number | null;
  status: number;
  plies: number;
};

export class ClubError extends Error {}

function addressVal(address: string): xdr.ScVal {
  return new Address(address).toScVal();
}

function u32Val(value: number): xdr.ScVal {
  return nativeToScVal(value, { type: "u32" });
}

function boolVal(value: boolean): xdr.ScVal {
  return nativeToScVal(value);
}

function movesVal(moves: number[]): xdr.ScVal {
  return xdr.ScVal.scvVec(moves.map((move) => xdr.ScVal.scvU32(move)));
}

function contract(): Contract {
  return new Contract(CONTRACT_ID);
}

async function read(functionName: string, args: xdr.ScVal[]): Promise<unknown> {
  const source = new Account(DUMMY_SOURCE, "0");
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract().call(functionName, ...args))
    .setTimeout(30)
    .build();

  const simulation = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(simulation)) {
    throw new ClubError(friendlyError(simulation.error));
  }
  if (!simulation.result) {
    throw new ClubError("La mesa del club no respondió.");
  }
  return scValToNative(simulation.result.retval);
}

function rawSealToSeal(raw: Record<string, unknown>): Seal {
  return {
    id: BigInt(raw.id as bigint),
    player: String(raw.player),
    level: Number(raw.level),
    outcome: Number(raw.outcome),
    reason: Number(raw.reason),
    rating_before: Number(raw.rating_before),
    rating_after: Number(raw.rating_after),
    plies: Number(raw.plies),
    played_at: BigInt(raw.played_at as bigint),
    review_until: BigInt(raw.review_until as bigint),
    seal: hexFromBytes(raw.seal),
    voided: Boolean(raw.voided),
  };
}

export async function readProfile(address: string): Promise<Profile> {
  const raw = (await read("profile", [addressVal(address)])) as Record<
    string,
    unknown
  >;
  return {
    rating: Number(raw.rating),
    games: Number(raw.games),
    wins: Number(raw.wins),
    draws: Number(raw.draws),
    losses: Number(raw.losses),
    joined_at: BigInt(raw.joined_at as bigint),
    last_played: BigInt(raw.last_played as bigint),
  };
}

export async function readLeaderboard(): Promise<LeaderRow[]> {
  const raw = (await read("leaderboard", [])) as Array<Record<string, unknown>>;
  return raw.map((row) => ({
    player: String(row.player),
    rating: Number(row.rating),
    games: Number(row.games),
  }));
}

export async function readSealIds(address: string): Promise<bigint[]> {
  const raw = (await read("seals_of", [addressVal(address)])) as bigint[];
  return raw.map((id) => BigInt(id));
}

export async function readSeal(id: bigint): Promise<Seal | null> {
  const raw = (await read("seal", [nativeToScVal(id, { type: "u64" })])) as
    | Record<string, unknown>
    | null;
  if (!raw) return null;
  return rawSealToSeal(raw);
}

export async function readActa(id: bigint): Promise<Acta | null> {
  const raw = (await read("acta", [nativeToScVal(id, { type: "u64" })])) as
    | Record<string, unknown>
    | null;
  if (!raw) return null;
  return {
    id: BigInt(raw.id as bigint),
    player: String(raw.player),
    level: Number(raw.level),
    outcome: Number(raw.outcome),
    reason: Number(raw.reason),
    moves: (raw.moves as number[]).map(Number),
    played_at: BigInt(raw.played_at as bigint),
    review_until: BigInt(raw.review_until as bigint),
    rating_before: Number(raw.rating_before),
    rating_after: Number(raw.rating_after),
    seal: hexFromBytes(raw.seal),
  };
}

export async function readSeals(address: string): Promise<Seal[]> {
  const ids = await readSealIds(address);
  const seals = await Promise.all(ids.map((id) => readSeal(id)));
  return seals
    .filter((seal): seal is Seal => Boolean(seal))
    .sort((a, b) => Number(b.id - a.id));
}

export async function previewGame(
  address: string,
  level: number,
  humanMoves: number[],
): Promise<Preview> {
  const raw = (await read("preview", [
    addressVal(address),
    u32Val(level),
    movesVal(humanMoves),
  ])) as Record<string, unknown>;
  return {
    bot_reply:
      raw.bot_reply === null || raw.bot_reply === undefined
        ? null
        : Number(raw.bot_reply),
    status: Number(raw.status),
    plies: Number(raw.plies),
  };
}

async function sleep(ms: number) {
  await new Promise((resolve) => window.setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      window.setTimeout(() => reject(new ClubError(message)), ms);
    }),
  ]);
}

export async function submitGame(
  address: string,
  level: number,
  humanMoves: number[],
  resign: boolean,
): Promise<Seal> {
  const accountResponse = await fetch(`${HORIZON_URL}/accounts/${address}`);
  if (!accountResponse.ok) {
    throw new ClubError("Tu carné de prácticas no está activo. Vuelve a entrar al club.");
  }
  const accountData = (await accountResponse.json()) as { sequence: string };
  const source = new Account(address, accountData.sequence);
  let tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract().call(
        "submit_game",
        addressVal(address),
        u32Val(level),
        movesVal(humanMoves),
        boolVal(resign),
      ),
    )
    .setTimeout(120)
    .build();

  try {
    tx = await server.prepareTransaction(tx);
  } catch (error) {
    throw new ClubError(friendlyError(String(error)));
  }

  const signed = await signTransaction(tx.toXDR(), {
    networkPassphrase: NETWORK_PASSPHRASE,
    address,
  });
  if (signed.error) {
    throw new ClubError(
      signed.error.message?.includes("rejected")
        ? "La firma se canceló. El acta no se envió."
        : "No se pudo firmar el acta. Inténtalo de nuevo.",
    );
  }

  const sent = await server.sendTransaction(
    TransactionBuilder.fromXDR(signed.signedTxXdr, NETWORK_PASSPHRASE),
  );
  if (sent.status === "ERROR") {
    throw new ClubError("El club rechazó el acta. Revisa la partida.");
  }

  for (let attempt = 0; attempt < 40; attempt += 1) {
    await sleep(1500);
    const result = await server.getTransaction(sent.hash);
    if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      if (!result.returnValue) {
        throw new ClubError("El acta se guardó sin respuesta de la mesa.");
      }
      return rawSealToSeal(
        scValToNative(result.returnValue) as Record<string, unknown>,
      );
    }
    if (result.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new ClubError(
        friendlyError(JSON.stringify(result.diagnosticEventsXdr ?? [])),
      );
    }
  }
  throw new ClubError(
    "La mesa tardó demasiado en confirmar. Revisa tu libro de actas antes de repetir.",
  );
}

export async function connectWallet(): Promise<string> {
  const connection = await withTimeout(
    isConnected(),
    2500,
    "No encontramos Varial en este navegador. Instálalo para abrir tu carné de socio.",
  );
  if (!connection.isConnected) {
    throw new ClubError(
      "No encontramos Varial en este navegador. Instálalo para abrir tu carné de socio.",
    );
  }
  const access = await withTimeout(
    requestAccess(),
    120_000,
    "La ventana de Varial no respondió. Inténtalo de nuevo.",
  );
  if (access.error) {
    throw new ClubError("No se autorizó la entrada al club.");
  }
  if (!access.address) {
    throw new ClubError("La cuenta no devolvió una dirección.");
  }
  return access.address;
}

export async function disconnectWallet(): Promise<void> {
  try {
    await withTimeout(disconnect(), 2500, "La cartera no respondió.");
  } catch {
    // Si la extensión no responde, cerramos la sesión local igualmente.
  }
}

export async function reconnectWallet(): Promise<string | null> {
  try {
    const allowed = await withTimeout(
      isAllowed(),
      2200,
      "La cartera no respondió a tiempo.",
    );
    if (!allowed.isAllowed) return null;
    const current = await withTimeout(
      getAddress(),
      2200,
      "La cartera no respondió a tiempo.",
    );
    return current.address || null;
  } catch {
    return null;
  }
}

export async function ensureFunded(address: string): Promise<void> {
  const account = await fetch(`${HORIZON_URL}/accounts/${address}`);
  if (account.status !== 404) return;
  try {
    await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(address)}`);
  } catch {
    throw new ClubError("No pudimos preparar tu carné de prácticas.");
  }
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await sleep(1000);
    const retry = await fetch(`${HORIZON_URL}/accounts/${address}`);
    if (retry.ok) return;
  }
  throw new ClubError(
    "Tu carné de prácticas aún se está preparando. Espera un momento y vuelve a intentarlo.",
  );
}

function friendlyError(raw: string): string {
  const detail = raw.toLowerCase();
  if (detail.includes("error(contract, #4)")) {
    return "El acta es demasiado larga para registrarla.";
  }
  if (detail.includes("error(contract, #5)")) {
    return "La mesa no reconoce una de las jugadas. La partida no se guardó.";
  }
  if (detail.includes("error(contract, #7)")) {
    return "La partida todavía no ha terminado.";
  }
  if (detail.includes("error(contract, #8)")) {
    return "La partida ya había terminado.";
  }
  if (detail.includes("error(contract, #3)")) {
    return "Ese rival no está disponible.";
  }
  if (detail.includes("error(contract, #2)")) {
    return "El club aún no ha abierto la mesa.";
  }
  if (detail.includes("timeout") || detail.includes("timed out")) {
    return "La red del club está tardando. Inténtalo de nuevo.";
  }
  if (detail.includes("insufficient") || detail.includes("balance")) {
    return "Tu carné de prácticas necesita fondos para firmar el acta.";
  }
  if (detail.includes("op_underfunded") || detail.includes("tx_insufficient")) {
    return "Tu carné de prácticas se quedó sin saldo para la firma.";
  }
  return "No se pudo completar la operación. Inténtalo de nuevo.";
}
