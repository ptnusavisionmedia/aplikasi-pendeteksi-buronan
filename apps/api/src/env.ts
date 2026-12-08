import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProduction: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required("DATABASE_URL"),
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  jwtSecret: required("JWT_SECRET"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "24h",
  // Matikan ("false") bila API terbuka ke internet: akun hasil daftar mandiri langsung aktif.
  allowPublicRegistration: process.env.ALLOW_PUBLIC_REGISTRATION !== "false",
  // Public base URL this API is reachable at (browser/mobile-facing). Used to build URLs for
  // things the API proxies on the client's behalf, e.g. /evidence/:objectName photo streaming.
  publicUrl: process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}`,
  detectionEngineUrl: process.env.DETECTION_ENGINE_URL ?? "http://localhost:8000",
  detectionEngineApiKey: process.env.DETECTION_ENGINE_API_KEY ?? "",
  mediamtx: {
    // Server-side: apps/api calls MediaMTX's config API to register/update RTSP->HLS paths.
    apiUrl: process.env.MEDIAMTX_API_URL ?? "http://127.0.0.1:9997",
    // Must match what docker compose hands MediaMTX (infra/docker-compose.yml).
    apiUser: process.env.MEDIAMTX_API_USER || "sigap-api",
    apiPassword: process.env.MEDIAMTX_API_PASSWORD || "buronan_dev_password",
    // Browser-facing: the URL the web dashboard's <video> player fetches HLS segments from.
    hlsBaseUrl: process.env.MEDIAMTX_HLS_BASE_URL ?? "http://localhost:8888",
    // Browser-facing: MediaMTX's WHEP (WebRTC-HTTP Egress Protocol) endpoint — Mode Fokus prefers
    // this over HLS when available, since WebRTC's sub-second glass-to-glass latency is the fix
    // for the "terasa lambat" complaint HLS's segment-buffering inherently can't match. Falls
    // back to HLS automatically if WebRTC negotiation fails (see live-feed player code).
    whepBaseUrl: process.env.MEDIAMTX_WHEP_BASE_URL ?? "http://localhost:8889",
    // detection-engine-facing: MediaMTX's own RTSP server. The detection loop reads a feed's
    // stream from here instead of connecting to the camera directly, so it shares MediaMTX's
    // single upstream camera connection with the Mode Fokus viewer rather than opening a second,
    // competing RTSP session on the camera (which some cameras, e.g. Tapo C200, can't sustain
    // alongside the first — the second session ends up fed stale/corrupted frames).
    rtspUrl: process.env.MEDIAMTX_RTSP_URL ?? "rtsp://localhost:8554",
  },
  // PRD v3: setiap provider bisa dipilih lewat env, supaya instalasi lokal (Docker Compose)
  // dan instalasi cloud (Supabase/Upstash/Qdrant Cloud) memakai source code yang sama.
  storageDriver: (process.env.STORAGE_DRIVER ?? "minio") as "minio" | "supabase",
  authProvider: (process.env.AUTH_PROVIDER ?? "local") as "local" | "supabase",
  supabase: {
    url: (process.env.SUPABASE_URL ?? "").replace(/\/$/, ""),
    secretKey: process.env.SUPABASE_SECRET_KEY ?? "",
    storageBucket: process.env.SUPABASE_STORAGE_BUCKET ?? "evidence",
  },
  minio: {
    endpoint: process.env.MINIO_ENDPOINT ?? "localhost",
    port: Number(process.env.MINIO_PORT ?? 9000),
    accessKey: process.env.MINIO_ACCESS_KEY ?? "buronan",
    secretKey: process.env.MINIO_SECRET_KEY ?? "buronan_dev_password",
    bucket: process.env.MINIO_BUCKET ?? "evidence",
    useSSL: process.env.MINIO_USE_SSL === "true",
  },
};
