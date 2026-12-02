import { Networks } from "@stellar/stellar-sdk";

/** Dirección del contrato desplegado en Testnet. */
export const CONTRACT_ID =
  import.meta.env.VITE_CONTRACT_ID ??
  "CDO25C4SH6VWI5D3RTIOGYXPVXPBYFOSUVULH2USDXKFOFND2TSGHP3K";

/** Solo en desarrollo: entra con un carné de muestra para revisar la interfaz. */
export const DEMO_ADDRESS =
  "GB23RDFFY76LU76LPZR6AVTAV44UHIEXJSXUYJ4FQSBFQ6P3FOIBM3ZW";
export const DEMO =
  import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has("demo");

export const RPC_URL = "https://soroban-testnet.stellar.org";
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const NETWORK_PASSPHRASE = Networks.TESTNET;

export const OPPONENTS = [
  {
    level: 0,
    name: "El Novato",
    rating: 800,
    tag: "Primer café",
    blurb: "Juega al azar. Una buena forma de calentar la muñeca.",
  },
  {
    level: 1,
    name: "El Autómata",
    rating: 1200,
    tag: "El clásico",
    blurb: "Codicioso y distraído: si ve una pieza, se lanza a por ella.",
  },
  {
    level: 2,
    name: "El Maestro de Latón",
    rating: 1500,
    tag: "Para valientes",
    blurb: "Calcula, amenaza y no regala nada. El orgullo del club.",
  },
] as const;

export const REVIEW_DAYS = 7;
export const ACTA_DAYS = 30;
