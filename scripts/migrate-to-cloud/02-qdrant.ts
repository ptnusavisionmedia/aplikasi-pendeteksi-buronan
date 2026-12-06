// Salin semua point (vector + payload) collection Qdrant lokal -> Qdrant Cloud. Idempoten (upsert by id).
//   pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/02-qdrant.ts [--dry-run]
import { assertDifferent, dryRun, hostOf, need, pick, run, table } from "./_common";

const BATCH = 100;

function client(baseUrl: string, apiKey?: string) {
  const base = baseUrl.replace(/\/$/, "");
  return async function call<T>(method: string, path: string, body?: unknown, allow404 = false): Promise<T | null> {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(apiKey ? { "api-key": apiKey } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 404 && allow404) return null;
    if (!res.ok) throw new Error(`Qdrant ${method} ${path} -> HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return ((await res.json()) as { result: T }).result;
  };
}

run("02 Qdrant lokal -> Qdrant Cloud", async () => {
  const sourceUrl = need("Qdrant sumber (lokal)", "SOURCE_QDRANT_URL", "LOCAL_QDRANT_URL", "QDRANT_URL");
  const targetUrl = need("Qdrant tujuan (cloud)", "TARGET_QDRANT_URL", "QDRANT_CLOUD_URL");
  const targetKey = need("Qdrant Cloud API key", "TARGET_QDRANT_API_KEY", "QDRANT_API_KEY");
  const collection = pick("QDRANT_COLLECTION") ?? "buronan_faces";
  const targetCollection = pick("TARGET_QDRANT_COLLECTION") ?? collection;
  assertDifferent("Qdrant", sourceUrl, targetUrl);
  console.log(`Sumber: ${hostOf(sourceUrl)} [${collection}]\nTujuan: ${hostOf(targetUrl)} [${targetCollection}]`);

  const src = client(sourceUrl, pick("SOURCE_QDRANT_API_KEY"));
  const dst = client(targetUrl, targetKey);
  const count = async (call: ReturnType<typeof client>, name: string) =>
    (await call<{ count: number }>("POST", `/collections/${name}/points/count`, { exact: true }))!.count;

  const info = await src<{ config: { params: { vectors: unknown } } }>("GET", `/collections/${collection}`);
  const vectors = info!.config.params.vectors;
  console.log(`Konfigurasi vector sumber: ${JSON.stringify(vectors)}`);
  const sourceCount = await count(src, collection);

  const existing = await dst<{ config: { params: { vectors: unknown } } }>("GET", `/collections/${targetCollection}`, undefined, true);
  if (existing) {
    if (JSON.stringify(existing.config.params.vectors) !== JSON.stringify(vectors)) {
      throw new Error(`Collection tujuan sudah ada dengan konfigurasi berbeda: ${JSON.stringify(existing.config.params.vectors)}`);
    }
  } else if (dryRun) {
    console.log("Collection tujuan belum ada — akan dibuat saat run sungguhan.");
  } else {
    await dst("PUT", `/collections/${targetCollection}`, { vectors });
    console.log("Collection tujuan dibuat.");
  }

  let offset: unknown = undefined;
  let copied = 0;
  do {
    const page = await src<{ points: { id: string | number; vector: unknown; payload: unknown }[]; next_page_offset: unknown }>(
      "POST", `/collections/${collection}/points/scroll`,
      { limit: BATCH, with_payload: true, with_vector: true, ...(offset != null ? { offset } : {}) }
    );
    const points = page!.points.map((p) => ({ id: p.id, vector: p.vector, payload: p.payload ?? {} }));
    if (points.length && !dryRun) await dst("PUT", `/collections/${targetCollection}/points?wait=true`, { points });
    copied += points.length;
    offset = page!.next_page_offset;
  } while (offset != null);

  const targetCount = existing || !dryRun ? await count(dst, targetCollection) : 0;
  table([{ collection, sumber: sourceCount, terbaca: copied, tujuan: targetCount, cocok: targetCount >= sourceCount ? "OK" : dryRun ? "(dry-run)" : "KURANG" }]);
  if (!dryRun && targetCount < sourceCount) throw new Error("Jumlah point tujuan lebih sedikit dari sumber.");
});
