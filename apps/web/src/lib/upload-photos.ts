import { apiClient } from "@/lib/api-client";

interface BulkPhotoResponse {
  results: ({ id: string } | { error: string; filename: string })[];
}

/** Uploads face photos and returns a message naming the ones that were refused, or null. The API
 * answers 201 even when some (or all) photos were not enrolled, so the body has to be checked. */
export async function uploadFacePhotos(buronanId: string, files: File[]): Promise<string | null> {
  const formData = new FormData();
  files.forEach((f) => formData.append("fotos", f));
  const { data } = await apiClient.post<BulkPhotoResponse>(`/buronan/${buronanId}/foto/bulk`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  const failed = data.results.flatMap((r) => ("error" in r ? [`${r.filename}: ${r.error}`] : []));
  return failed.length > 0 ? `${failed.length} foto tidak terdaftar. ${failed.join("; ")}` : null;
}
