import { randomUUID } from "crypto";
import { Client } from "minio";
import { env } from "../env";

export const minioClient = new Client({
  endPoint: env.minio.endpoint,
  port: env.minio.port,
  useSSL: env.minio.useSSL,
  accessKey: env.minio.accessKey,
  secretKey: env.minio.secretKey,
});

const isSupabase = env.storageDriver === "supabase";

function supabaseObjectPath(objectName: string) {
  return `${encodeURIComponent(env.supabase.storageBucket)}/${encodeURIComponent(objectName)}`;
}

/** URL publik sebuah objek di bucket Supabase Storage (bucket harus public). */
export function supabasePublicEvidenceUrl(objectName: string) {
  return `${env.supabase.url}/storage/v1/object/public/${supabaseObjectPath(objectName)}`;
}

export async function ensureEvidenceBucket() {
  if (isSupabase) {
    const bucket = env.supabase.storageBucket;
    if (!env.supabase.url || !env.supabase.secretKey) {
      console.warn("[storage] STORAGE_DRIVER=supabase tapi SUPABASE_URL/SUPABASE_SECRET_KEY kosong — upload foto akan gagal.");
      return;
    }
    const res = await fetch(`${env.supabase.url}/storage/v1/bucket/${encodeURIComponent(bucket)}`, {
      headers: { Authorization: `Bearer ${env.supabase.secretKey}` },
    }).catch(() => null);
    if (!res?.ok) {
      console.warn(
        `[storage] Bucket Supabase Storage "${bucket}" tidak bisa diverifikasi (status ${res?.status ?? "tidak terhubung"}) — cek SUPABASE_STORAGE_BUCKET dan buat bucket public di dashboard Supabase.`
      );
    }
    return;
  }

  const exists = await minioClient.bucketExists(env.minio.bucket).catch(() => false);
  if (!exists) await minioClient.makeBucket(env.minio.bucket);
}

export async function uploadEvidenceFile(buffer: Buffer, originalName: string, contentType: string) {
  const ext = originalName.includes(".") ? originalName.split(".").pop() : "bin";
  const objectName = `${randomUUID()}.${ext}`;

  if (isSupabase) {
    const res = await fetch(`${env.supabase.url}/storage/v1/object/${supabaseObjectPath(objectName)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.supabase.secretKey}`, "Content-Type": contentType },
      body: new Uint8Array(buffer),
    });
    if (!res.ok) {
      throw new Error(`Upload ke Supabase Storage gagal (${res.status}): ${await res.text().catch(() => "")}`);
    }
    // Domain publik standar (*.supabase.co), bukan lewat proxy API — ini inti perbaikan PRD v3
    // untuk foto yang kadang gagal tampil lewat domain tunnel.
    return supabasePublicEvidenceUrl(objectName);
  }

  await minioClient.putObject(env.minio.bucket, objectName, buffer, buffer.length, {
    "Content-Type": contentType,
  });

  // Served through the API's own /evidence/:objectName proxy rather than a direct MinIO URL:
  // MinIO/S3Mock only listens on this host's internal network, and its bucket has no auth of its
  // own (see ensureEvidenceBucket) — proxying through the API means the object storage never has
  // to be exposed publicly itself, only the already-public API is.
  return `${env.publicUrl}/evidence/${objectName}`;
}

export function evidenceRetentionDate(fromDate = new Date()) {
  const retentionDays = 90;
  return new Date(fromDate.getTime() + retentionDays * 24 * 60 * 60 * 1000);
}

export async function getEvidenceUrl(objectName: string, expirySeconds = 60 * 60) {
  if (isSupabase) return supabasePublicEvidenceUrl(objectName);
  return minioClient.presignedGetObject(env.minio.bucket, objectName, expirySeconds);
}
