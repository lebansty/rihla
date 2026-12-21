import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { config, s3Enabled } from "@/lib/config";

export interface StorageProvider {
  readonly kind: "s3" | "local";
  put(key: string, body: Buffer, mimeType: string): Promise<void>;
  /** Short-lived URL for viewing the object. */
  signedViewUrl(key: string, mimeType: string, ttlSeconds?: number): Promise<string>;
  /** Short-lived URL a client can PUT the object to (S3 only; local uploads go through the API). */
  signedUploadUrl?(key: string, mimeType: string, ttlSeconds?: number): Promise<string>;
  read(key: string): Promise<Buffer | null>;
  /** Delete the object; a missing object is not an error. */
  remove(key: string): Promise<void>;
}

const VIEW_TTL = 300;

// ---------------- S3 / Cloudflare R2 ----------------
class S3Storage implements StorageProvider {
  readonly kind = "s3" as const;
  private client: S3Client;
  private bucket: string;
  constructor() {
    const c = config();
    this.bucket = c.S3_BUCKET!;
    this.client = new S3Client({
      region: c.S3_REGION,
      endpoint: c.S3_ENDPOINT || undefined,
      forcePathStyle: Boolean(c.S3_ENDPOINT),
      credentials: { accessKeyId: c.S3_ACCESS_KEY_ID!, secretAccessKey: c.S3_SECRET_ACCESS_KEY! },
    });
  }
  async put(key: string, body: Buffer, mimeType: string) {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: mimeType }));
  }
  async signedViewUrl(key: string, mimeType: string, ttl = VIEW_TTL) {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseContentType: mimeType }),
      { expiresIn: ttl },
    );
  }
  async signedUploadUrl(key: string, mimeType: string, ttl = VIEW_TTL) {
    return getSignedUrl(this.client, new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: mimeType }), {
      expiresIn: ttl,
    });
  }
  async read(key: string) {
    try {
      const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      const bytes = await res.Body?.transformToByteArray();
      return bytes ? Buffer.from(bytes) : null;
    } catch {
      return null;
    }
  }
  async remove(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

// ---------------- Local disk fallback (zero setup) ----------------
function localSign(key: string, exp: number): string {
  return createHmac("sha256", config().SESSION_SECRET).update(`${key}:${exp}`).digest("hex");
}

export function verifyLocalSignature(key: string, exp: number, sig: string): boolean {
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = Buffer.from(localSign(key, exp));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

function safeLocalPath(key: string): string {
  const root = path.resolve(config().LOCAL_UPLOAD_DIR);
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep)) throw new Error("Invalid storage key");
  return full;
}

class LocalStorage implements StorageProvider {
  readonly kind = "local" as const;
  async put(key: string, body: Buffer) {
    const p = safeLocalPath(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, body);
  }
  async signedViewUrl(key: string, _mimeType: string, ttl = VIEW_TTL) {
    const exp = Math.floor(Date.now() / 1000) + ttl;
    const qs = new URLSearchParams({ key, exp: String(exp), sig: localSign(key, exp) });
    return `/api/files?${qs.toString()}`;
  }
  async read(key: string) {
    try {
      return await fs.readFile(safeLocalPath(key));
    } catch {
      return null;
    }
  }
  async remove(key: string) {
    await fs.rm(safeLocalPath(key), { force: true });
  }
}

let instance: StorageProvider | null = null;
export function storage(): StorageProvider {
  if (!instance) instance = s3Enabled() ? new S3Storage() : new LocalStorage();
  return instance;
}

/** Best-effort delete of stored files (e.g. after their Document rows were removed). Returns how many failed. */
export async function removeStoredFiles(keys: string[]): Promise<number> {
  let failed = 0;
  for (const key of keys) {
    try {
      await storage().remove(key);
    } catch {
      failed++;
    }
  }
  return failed;
}
