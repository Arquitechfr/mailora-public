// Generated from the Mailora apps, which use this same code. Do not edit.
import { hmac } from "@noble/hashes/hmac.js";
import { sha1 } from "@noble/hashes/legacy.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import type { LoginFields, TotpAlgorithm, TotpFields, VaultItemData, VaultItemType } from "./items.js";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function decodeBase32(input: string): Uint8Array | null {
  const clean = input.toUpperCase().replace(/[\s=-]/g, "");
  if (!clean || /[^A-Z2-7]/.test(clean)) return null;
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    buffer = ((buffer << 5) | BASE32.indexOf(char)) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

const HASHES = { SHA1: sha1, SHA256: sha256, SHA512: sha512 } as const;

export function hotp(secret: Uint8Array, counter: number, digits = 6, algorithm: TotpAlgorithm = "SHA1"): string {
  const message = new Uint8Array(8);
  new DataView(message.buffer).setBigUint64(0, BigInt(counter), false);
  const mac = hmac(HASHES[algorithm], secret, message);
  const offset = mac[mac.length - 1]! & 0x0f;
  const binary =
    ((mac[offset]! & 0x7f) << 24) | (mac[offset + 1]! << 16) | (mac[offset + 2]! << 8) | mac[offset + 3]!;
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export interface TotpCode {
  code: string;

  remaining: number;
  period: number;
}

export function totpAt(fields: Pick<TotpFields, "secret" | "algorithm" | "digits" | "period">, nowMs = Date.now()): TotpCode | null {
  const secret = decodeBase32(fields.secret);
  if (!secret || secret.length === 0) return null;
  const seconds = Math.floor(nowMs / 1000);
  return {
    code: hotp(secret, Math.floor(seconds / fields.period), fields.digits, fields.algorithm),
    remaining: fields.period - (seconds % fields.period),
    period: fields.period,
  };
}

export function parseTotpInput(input: string): Omit<TotpFields, never> | null {
  const trimmed = input.trim();
  if (/^otpauth:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      if (url.host.toLowerCase() !== "totp") return null;
      const label = decodeURIComponent(url.pathname.replace(/^\//, ""));
      const colon = label.indexOf(":");
      const labelIssuer = colon >= 0 ? label.slice(0, colon) : "";
      const account = colon >= 0 ? label.slice(colon + 1) : label;
      const secret = (url.searchParams.get("secret") ?? "").toUpperCase();
      const algorithm = (url.searchParams.get("algorithm") ?? "SHA1").toUpperCase();
      const digits = Number(url.searchParams.get("digits") ?? 6);
      const period = Number(url.searchParams.get("period") ?? 30);
      if (!decodeBase32(secret)) return null;
      return {
        secret,
        issuer: url.searchParams.get("issuer") ?? labelIssuer ?? "",
        account: (account ?? "").trim(),
        algorithm: algorithm === "SHA256" || algorithm === "SHA512" ? algorithm : "SHA1",
        digits: digits === 7 || digits === 8 ? digits : 6,
        period: period >= 10 && period <= 300 ? Math.round(period) : 30,
      };
    } catch {
      return null;
    }
  }
  const secret = trimmed.toUpperCase().replace(/[\s-]/g, "");
  return decodeBase32(secret) ? { secret, issuer: "", account: "", algorithm: "SHA1", digits: 6, period: 30 } : null;
}

export interface TotpSourceItem {
  id: string;
  type: VaultItemType | string;
  deletedAt?: string | null;
  data: Pick<VaultItemData, "name" | "fields"> | null;
}

export interface TotpListEntry {
  itemId: string;
  name: string;
  fields: TotpFields;
}

export function totpFieldsFromItem(item: TotpSourceItem): TotpFields | null {
  if (!item.data || item.deletedAt) return null;
  if (item.type === "totp") {
    const raw = item.data.fields as TotpFields;
    const parsed = parseTotpInput(raw.secret);
    if (!parsed) return null;
    return {
      secret: parsed.secret,
      issuer: raw.issuer || parsed.issuer,
      account: raw.account || parsed.account,
      algorithm: raw.algorithm || parsed.algorithm,
      digits: raw.digits || parsed.digits,
      period: raw.period || parsed.period,
    };
  }
  if (item.type === "login") {
    const totp = (item.data.fields as LoginFields).totp;
    return totp ? parseTotpInput(totp) : null;
  }
  return null;
}

export function listTotpEntries(items: readonly TotpSourceItem[], query = ""): TotpListEntry[] {
  const q = query.trim().toLocaleLowerCase();
  const out: TotpListEntry[] = [];
  for (const item of items) {
    const fields = totpFieldsFromItem(item);
    if (!fields) continue;
    const name = item.data?.name?.trim() || fields.issuer || fields.account || item.id;
    if (q && !name.toLocaleLowerCase().includes(q)) continue;
    out.push({ itemId: item.id, name, fields });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}
