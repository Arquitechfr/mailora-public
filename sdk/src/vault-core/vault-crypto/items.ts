// Generated from the Mailora apps, which use this same code. Do not edit.
export const VAULT_ITEM_TYPES = [
  "login",
  "note",
  "card",
  "identity",
  "totp",
  "file",
  "folder",
  "passkey",
  "ssh",
  "wifi",
  "custom",
] as const;
export type VaultItemType = (typeof VAULT_ITEM_TYPES)[number];

export function isVaultItemType(value: string | null | undefined): value is VaultItemType {
  return value != null && (VAULT_ITEM_TYPES as readonly string[]).includes(value);
}

export interface CustomField {
  label: string;
  value: string;
  hidden: boolean;
}

export interface LoginFields {
  username: string;
  password: string;
  urls: string[];

  totp: string;

  passwordUpdatedAt: string | null;
}

export interface CardFields {
  holder: string;
  number: string;
  expMonth: string;
  expYear: string;
  cvv: string;
  pin: string;
  brand: string;
}

export const IDENTITY_DOCUMENT_TYPES = ["", "passport", "idCard", "driverLicense", "residencePermit", "other"] as const;
export type IdentityDocumentType = (typeof IDENTITY_DOCUMENT_TYPES)[number];

export interface IdentityFields {
  firstName: string;
  lastName: string;
  birthDate: string;
  nationality: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  postalCode: string;
  city: string;
  region: string;
  country: string;
  documentType: IdentityDocumentType;
  documentNumber: string;
  issuedAt: string;
  expiresAt: string;
}

export const TOTP_ALGORITHMS = ["SHA1", "SHA256", "SHA512"] as const;
export type TotpAlgorithm = (typeof TOTP_ALGORITHMS)[number];

export interface TotpFields {
  secret: string;
  issuer: string;
  account: string;
  algorithm: TotpAlgorithm;
  digits: 6 | 7 | 8;
  period: number;
}

export const KEPT_KINDS = ["signature", "dictionary"] as const;
export type KeptKind = (typeof KEPT_KINDS)[number];

export const VERSION_NAME_MAX = 80;

export interface FileFields {
  fileName: string;
  mimeType: string;
  size: number;

  fileId: string;

  sha256?: string;

  thumb?: string;

  template?: boolean;

  kept?: KeptKind;

  versionName?: string;
}

export const FILE_THUMB_MAX_CHARS = 120_000;
const THUMB_DATA_URL = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isFileThumb(value: unknown): value is string {
  return typeof value === "string" && value.length <= FILE_THUMB_MAX_CHARS && THUMB_DATA_URL.test(value);
}

export interface FolderFields {
  color: string;
}

export interface PasskeyFields {
  rpId: string;
  rpName: string;
  userName: string;
  userDisplayName: string;

  credentialId: string;

  userHandle: string;

  privateKey: string;
  createdAt: string;
}

export interface SshFields {
  privateKey: string;
  publicKey: string;
  fingerprint: string;
}

export const WIFI_SECURITY = ["", "wpa2", "wpa3", "wep", "none"] as const;
export type WifiSecurity = (typeof WIFI_SECURITY)[number];

export interface WifiFields {
  ssid: string;
  password: string;
  security: WifiSecurity;
}

export type CustomItemFields = Record<string, never>;

export interface ItemFieldsByType {
  login: LoginFields;
  note: Record<string, never>;
  card: CardFields;
  identity: IdentityFields;
  totp: TotpFields;
  file: FileFields;
  folder: FolderFields;
  passkey: PasskeyFields;
  ssh: SshFields;
  wifi: WifiFields;
  custom: CustomItemFields;
}

export interface VaultItemData<T extends VaultItemType = VaultItemType> {
  v: 1;
  name: string;
  notes: string;
  tags: string[];
  custom: CustomField[];
  fields: ItemFieldsByType[T];
}

const MAX_TEXT = 10_000;
const MAX_NOTES = 100_000;

const str = (value: unknown, max = MAX_TEXT): string => (typeof value === "string" ? value.slice(0, max) : "");
const strList = (value: unknown, max = 50): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string").slice(0, max).map((v) => v.slice(0, 2_000)) : [];
const oneOf = <T extends string | number>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

export function splitJoinedUrls(joined: string): string[] {
  const out: string[] = [];
  let current = "";

  for (const chunk of joined.replace(/[\s;|]+(?=[a-z][a-z0-9+.-]*:\/\/)|[\r\n]+/gi, ",").split(",")) {
    const next = chunk.trim();
    const bareHost = !/[/?#]/.test(current.replace(/^[a-z][a-z0-9+.-]*:\/\//i, ""));
    if (current === "" || /^[a-z][a-z0-9+.-]*:\/\//i.test(next) || bareHost || /^\s/.test(chunk)) {
      if (current) out.push(current);
      current = next;
    } else current += `,${chunk.trimEnd()}`;
  }
  if (current) out.push(current);
  return out;
}

function parseFields(type: VaultItemType, raw: Record<string, unknown>): ItemFieldsByType[VaultItemType] {
  switch (type) {
    case "login":
      return {
        username: str(raw.username),
        password: str(raw.password),

        urls: [...new Set(strList(raw.urls).flatMap(splitJoinedUrls))].slice(0, 50),
        totp: str(raw.totp),
        passwordUpdatedAt: typeof raw.passwordUpdatedAt === "string" ? raw.passwordUpdatedAt : null,
      };
    case "card":
      return {
        holder: str(raw.holder), number: str(raw.number), expMonth: str(raw.expMonth), expYear: str(raw.expYear),
        cvv: str(raw.cvv), pin: str(raw.pin), brand: str(raw.brand),
      };
    case "identity":
      return {
        firstName: str(raw.firstName), lastName: str(raw.lastName), birthDate: str(raw.birthDate),
        nationality: str(raw.nationality), email: str(raw.email), phone: str(raw.phone),
        addressLine1: str(raw.addressLine1), addressLine2: str(raw.addressLine2), postalCode: str(raw.postalCode),
        city: str(raw.city), region: str(raw.region), country: str(raw.country),
        documentType: oneOf(raw.documentType, IDENTITY_DOCUMENT_TYPES, ""),
        documentNumber: str(raw.documentNumber), issuedAt: str(raw.issuedAt), expiresAt: str(raw.expiresAt),
      };
    case "totp":
      return {
        secret: str(raw.secret), issuer: str(raw.issuer), account: str(raw.account),
        algorithm: oneOf(raw.algorithm, TOTP_ALGORITHMS, "SHA1"),
        digits: oneOf(raw.digits, [6, 7, 8] as const, 6),
        period: typeof raw.period === "number" && raw.period >= 10 && raw.period <= 300 ? Math.round(raw.period) : 30,
      };
    case "file":
      return {
        fileName: str(raw.fileName, 255), mimeType: str(raw.mimeType, 255),
        size: typeof raw.size === "number" && raw.size >= 0 ? raw.size : 0, fileId: str(raw.fileId, 24),
        ...(typeof raw.sha256 === "string" && /^[0-9a-f]{64}$/.test(raw.sha256) ? { sha256: raw.sha256 } : {}),
        ...(isFileThumb(raw.thumb) ? { thumb: raw.thumb } : {}),
        ...(raw.template === true ? { template: true } : {}),
        ...(KEPT_KINDS.some((kind) => kind === raw.kept) ? { kept: raw.kept as KeptKind } : {}),
        ...(str(raw.versionName) ? { versionName: str(raw.versionName, VERSION_NAME_MAX) } : {}),
      };
    case "folder":
      return { color: str(raw.color, 32) };
    case "passkey":
      return {
        rpId: str(raw.rpId, 253), rpName: str(raw.rpName, 300), userName: str(raw.userName, 300), userDisplayName: str(raw.userDisplayName, 300),
        credentialId: str(raw.credentialId, 1_400), userHandle: str(raw.userHandle, 200), privateKey: str(raw.privateKey, 1_000),
        createdAt: str(raw.createdAt, 40),
      };
    case "ssh":
      return {
        privateKey: str(raw.privateKey, MAX_NOTES),
        publicKey: str(raw.publicKey, MAX_NOTES),
        fingerprint: str(raw.fingerprint, 300),
      };
    case "wifi":
      return {
        ssid: str(raw.ssid, 300),
        password: str(raw.password),
        security: oneOf(raw.security, WIFI_SECURITY, ""),
      };
    case "custom":
    case "note":
      return {};
  }
}

export function parseItemData<T extends VaultItemType>(type: T, raw: unknown): VaultItemData<T> {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fields = (obj.fields && typeof obj.fields === "object" ? obj.fields : {}) as Record<string, unknown>;
  return {
    v: 1,
    name: str(obj.name, 300),
    notes: str(obj.notes, MAX_NOTES),
    tags: strList(obj.tags, 30).map((t) => t.trim()).filter(Boolean),
    custom: Array.isArray(obj.custom)
      ? obj.custom.slice(0, 50).map((c) => {
          const field = (c ?? {}) as Record<string, unknown>;
          return { label: str(field.label, 200), value: str(field.value), hidden: field.hidden === true };
        })
      : [],
    fields: parseFields(type, fields) as ItemFieldsByType[T],
  };
}

export function emptyItemData<T extends VaultItemType>(type: T, name = ""): VaultItemData<T> {
  return parseItemData(type, { name, fields: {} });
}

export function itemSubtitle(type: VaultItemType, data: VaultItemData): string {
  const f = data.fields as unknown as Record<string, unknown>;
  switch (type) {
    case "login":
      return str(f.username) || hostOf(strList(f.urls)[0] ?? "");
    case "card": {
      const digits = str(f.number).replace(/\D/g, "");
      return digits.length >= 4 ? `•••• ${digits.slice(-4)}` : str(f.holder);
    }
    case "identity":
      return [str(f.firstName), str(f.lastName)].filter(Boolean).join(" ");
    case "totp":
      return [str(f.issuer), str(f.account)].filter(Boolean).join(" · ");
    case "file":
      return str(f.fileName);
    case "folder":
      return "";
    case "passkey":
      return [str(f.userName), str(f.rpId)].filter(Boolean).join(" · ");
    case "ssh":
      return str(f.fingerprint);
    case "wifi":
      return str(f.ssid);
    case "custom":
    case "note":
      return data.notes.split("\n")[0]?.slice(0, 80) ?? "";
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
