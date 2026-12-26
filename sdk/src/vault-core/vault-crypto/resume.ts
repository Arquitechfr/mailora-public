// Generated from the Mailora apps, which use this same code. Do not edit.
import { unwrapKey, wrapKey } from "./aead.js";
import { fromBase64Url, toBase64Url, wipe } from "./encoding.js";
import { hkdfLabel } from "./kdf.js";
import type { VaultCryptoPlatform } from "./platform.js";

const SECRET_BYTES = 32;
export const uskResumeContext = (userId: string, resumeId: string) => `mailora:v1:usk:resume:${userId}:${resumeId}`;

export interface LocalResumeRecord {
  v: 1;
  resumeId: string;
  userId: string;
  secret: string;
  wrappedUserKey: string;
}

export interface ResumeServerPart {
  resumeId: string;
  proof: string;
  serverShare: string;
}

function resumeKek(secret: Uint8Array, share: Uint8Array): Uint8Array {
  const ikm = new Uint8Array(secret.length + share.length);
  ikm.set(secret);
  ikm.set(share, secret.length);
  try {
    return hkdfLabel(ikm, "resume-kek");
  } finally {
    wipe(ikm);
  }
}

export async function sealResume(
  platform: VaultCryptoPlatform,
  userId: string,
  userKey: Uint8Array,
): Promise<{ local: LocalResumeRecord; server: ResumeServerPart }> {
  const resumeId = toBase64Url(platform.randomBytes(16));
  const secret = platform.randomBytes(SECRET_BYTES);
  const share = platform.randomBytes(SECRET_BYTES);
  const kek = resumeKek(secret, share);
  try {
    const wrapped = await wrapKey(platform, kek, userKey, uskResumeContext(userId, resumeId));
    return {
      local: { v: 1, resumeId, userId, secret: toBase64Url(secret), wrappedUserKey: toBase64Url(wrapped) },
      server: { resumeId, proof: resumeProof(toBase64Url(secret)), serverShare: toBase64Url(share) },
    };
  } finally {
    wipe(secret, share, kek);
  }
}

export function resumeProof(secret: string): string {
  const bytes = fromBase64Url(secret);
  const proof = hkdfLabel(bytes, "resume-auth");
  try {
    return toBase64Url(proof);
  } finally {
    wipe(bytes, proof);
  }
}

export async function openResume(platform: VaultCryptoPlatform, local: LocalResumeRecord, serverShare: string): Promise<Uint8Array> {
  const secret = fromBase64Url(local.secret);
  const share = fromBase64Url(serverShare);
  const kek = resumeKek(secret, share);
  try {
    return await unwrapKey(platform, kek, fromBase64Url(local.wrappedUserKey), uskResumeContext(local.userId, local.resumeId));
  } finally {
    wipe(secret, share, kek);
  }
}

export function parseLocalResumeRecord(value: unknown): LocalResumeRecord | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Partial<LocalResumeRecord>;
  const texts = [r.resumeId, r.userId, r.secret, r.wrappedUserKey];
  return r.v === 1 && texts.every((x) => typeof x === "string" && x.length > 0) ? (r as LocalResumeRecord) : null;
}
