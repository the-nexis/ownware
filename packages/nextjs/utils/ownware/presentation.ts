import { type Address, type Hex, formatEther, keccak256 } from "viem";

export function sameAddress(a?: string, b?: string) {
  return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
}
export function shortAddress(address: Address) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
export function eth(value: bigint) {
  return formatEther(value);
}
export function dateTime(timestamp: bigint) {
  return new Date(Number(timestamp) * 1000).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
export function dataURI(mime: string, text: string) {
  const bytes = new TextEncoder().encode(text);
  return `data:${mime};base64,${btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""))}`;
}
export function readInlineText(uri: string, hash: Hex) {
  if (!uri.startsWith("data:text/plain;base64,")) return undefined;
  try {
    const bytes = Uint8Array.from(atob(uri.slice(uri.indexOf(",") + 1)), char => char.charCodeAt(0));
    return keccak256(bytes) === hash ? new TextDecoder().decode(bytes) : undefined;
  } catch {
    return undefined;
  }
}
export function description(uri: string) {
  if (!uri.startsWith("data:application/json;base64,")) return undefined;
  try {
    const bytes = Uint8Array.from(atob(uri.slice(uri.indexOf(",") + 1)), char => char.charCodeAt(0));
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (value && typeof value === "object" && "description" in value && typeof value.description === "string")
      return value.description.slice(0, 240);
  } catch {
    /* External metadata is intentionally not fetched automatically. */
  }
  return undefined;
}

export function positiveId(value: string) {
  if (!/^[1-9]\d{0,77}$/.test(value)) return undefined;
  const id = BigInt(value);
  return id <= (1n << 256n) - 1n ? id : undefined;
}
