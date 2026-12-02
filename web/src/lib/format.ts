export function memberNumber(address: string): string {
  return address.slice(-6).toUpperCase();
}

export function memberLabel(address: string): string {
  return `Socio ${memberNumber(address)}`;
}

export function formatDate(timestamp: bigint | number): string {
  return new Intl.DateTimeFormat("es-CR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(Number(timestamp) * 1000));
}

export function formatShortDate(timestamp: bigint | number): string {
  return new Intl.DateTimeFormat("es-CR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(Number(timestamp) * 1000));
}

export function formatDateTime(timestamp: bigint | number): string {
  return new Intl.DateTimeFormat("es-CR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(Number(timestamp) * 1000));
}

export function daysLeft(timestamp: bigint | number): number {
  const ms = Number(timestamp) * 1000 - Date.now();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

export function signed(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

export function winRate(wins: number, games: number): number {
  if (!games) return 0;
  return Math.round((wins / games) * 100);
}

export function pad2(value: number): string {
  return value.toString().padStart(2, "0");
}
