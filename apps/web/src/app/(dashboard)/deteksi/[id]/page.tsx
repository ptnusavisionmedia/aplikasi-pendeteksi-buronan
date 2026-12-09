"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ScanFace, Siren, Download, ExternalLink, ShieldCheck, Check, X } from "lucide-react";
import { apiClient, apiErrorMessage } from "@/lib/api-client";
import { useAuthStore } from "@/store/auth-store";
import { Badge, Select, Textarea, PrimaryButton, GhostButton, ErrorText, SuccessText } from "@/components/form";
import { RetryImage } from "@/components/retry-image";
import { detectionStatusMeta } from "@/lib/detection-status";
import type { DetectionEvent } from "@/lib/types";

interface Instansi {
  id: string;
  nama: string;
  jenis: string;
  wilayah: string;
}

export default function DetectionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const user = useAuthStore((s) => s.user);
  const canEscalate = user?.role === "ADMIN";
  const queryClient = useQueryClient();

  const { data: event, isError } = useQuery({
    queryKey: ["detections", id],
    queryFn: async () => (await apiClient.get<DetectionEvent>(`/detections/${id}`)).data,
  });

  const { data: instansiList } = useQuery({
    queryKey: ["instansi"],
    enabled: canEscalate,
    queryFn: async () => (await apiClient.get<Instansi[]>("/instansi")).data,
  });

  const [instansiTujuanId, setInstansiTujuanId] = useState("");
  const [catatan, setCatatan] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [alasan, setAlasan] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);

  async function onReview(action: "confirm" | "reject") {
    setReviewError(null);
    if (action === "reject" && !alasan.trim()) {
      setReviewError("Isi alasan penolakan dulu.");
      return;
    }
    setReviewing(true);
    try {
      await apiClient.patch(`/detections/${id}/${action}`, action === "reject" ? { reason: alasan.trim() } : {});
    } catch (err) {
      setReviewError(apiErrorMessage(err, "Gagal menyimpan hasil tinjauan"));
    } finally {
      // Also after a failure: "sudah ditinjau" means another officer got there first.
      await queryClient.invalidateQueries({ queryKey: ["detections"] });
      setReviewing(false);
    }
  }

  async function onEscalate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiClient.post("/escalations", { detectionEventId: id, instansiTujuanId, catatan: catatan || undefined });
      setSuccess("Eskalasi berhasil dibuat.");
      setCatatan("");
    } catch (err) {
      setError(apiErrorMessage(err, "Gagal membuat eskalasi"));
    } finally {
      setLoading(false);
    }
  }

  if (!event) {
    return <p className="text-[13px] text-muted">{isError ? "Data deteksi tidak ditemukan." : "Memuat data..."}</p>;
  }
  const confirmed = event.status === "CONFIRMED_BY_OFFICER";
  const rejected = event.status === "REJECTED_FALSE_POSITIVE";

  const fotoUtama = event.buronan?.fotos?.find((f) => f.isPrimary) ?? event.buronan?.fotos?.[0];

  return (
    <div className={canEscalate ? "grid grid-cols-1 md:grid-cols-3 gap-5" : "grid grid-cols-1 gap-5"}>
      <div className={`bento-cell flex flex-col gap-4 ${canEscalate ? "md:col-span-2" : ""}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {fotoUtama ? (
              <RetryImage
                src={fotoUtama.urlFoto}
                alt={event.buronan?.nama ?? "Buronan"}
                className="w-10 h-10 rounded-lg object-cover"
              />
            ) : (
              <div className="w-10 h-10 rounded-lg bg-canvas flex items-center justify-center text-muted">
                <ScanFace className="w-5 h-5" />
              </div>
            )}
            <div>
              <div className="font-bold text-[15px]">{event.buronan?.nama ?? "Tidak dikenali"}</div>
              <div className="text-[12px] text-muted">{new Date(event.detectedAt).toLocaleString("id-ID")}</div>
            </div>
          </div>
          <Badge tone={detectionStatusMeta(event.status).tone}>
            {detectionStatusMeta(event.status).label}
          </Badge>
        </div>

        <div className="grid grid-cols-2 gap-3 text-[12.5px]">
          <div className="bg-canvas rounded-xl px-3 py-2.5">
            <div className="text-muted">Confidence score</div>
            <div className="font-bold text-[16px] tabular">{Math.round(event.confidenceScore * 100)}%</div>
          </div>
          <div className="bg-canvas rounded-xl px-3 py-2.5">
            <div className="text-muted">Sumber</div>
            <div className="font-bold">{event.cctvFeed?.nama ?? "Upload manual"}</div>
          </div>
        </div>

        {(fotoUtama || event.evidence) && (
          <div>
            <div className="text-[12.5px] font-semibold mb-2">Perbandingan Wajah</div>
            <div className="grid grid-cols-2 gap-3">
              {fotoUtama && (
                <div>
                  <div className="text-[11px] text-muted mb-1">Foto buronan terdaftar</div>
                  <RetryImage
                    src={fotoUtama.urlFoto}
                    alt={event.buronan?.nama ?? "Buronan"}
                    className="rounded-xl border border-line w-full aspect-square object-cover"
                  />
                </div>
              )}
              {event.evidence && (
                <div>
                  <div className="text-[11px] text-muted mb-1">Tertangkap CCTV / evidence</div>
                  <RetryImage
                    src={event.evidence.fileUrl}
                    alt="Evidence"
                    className="rounded-xl border border-line w-full aspect-square object-cover"
                  />
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 mt-2">
              {event.evidence && (
                <a
                  href={event.evidence.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-primary hover:underline"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh evidence
                </a>
              )}
              {event.buronan && (
                <Link
                  href={`/buronan/${event.buronan.id}`}
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-primary hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Lihat profil buronan
                </Link>
              )}
            </div>
          </div>
        )}
      </div>

      {canEscalate && (
        <div className="flex flex-col gap-5">
          {!confirmed && !rejected && (
            <div className="bento-cell flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-primary" />
                <span className="font-bold text-[14px]">Tinjau Kecocokan</span>
              </div>
              <p className="text-[12px] text-muted">
                Bandingkan kedua foto. Eskalasi baru bisa dikirim setelah kecocokan dikonfirmasi petugas.
              </p>
              <ErrorText>{reviewError}</ErrorText>
              <PrimaryButton type="button" onClick={() => onReview("confirm")} disabled={reviewing}>
                <Check className="w-4 h-4" /> Konfirmasi Cocok
              </PrimaryButton>
              <Textarea
                rows={2}
                value={alasan}
                onChange={(e) => setAlasan(e.target.value)}
                placeholder="Alasan penolakan (wajib bila menolak)"
              />
              <GhostButton type="button" onClick={() => onReview("reject")} disabled={reviewing} className="text-coral">
                <X className="w-4 h-4" /> Tolak (Salah Deteksi)
              </GhostButton>
            </div>
          )}

          {rejected && (
            <div className="bento-cell text-[12.5px] text-muted">
              Kecocokan ini sudah ditolak sebagai salah deteksi.
            </div>
          )}

          {confirmed && (
            <form onSubmit={onEscalate} className="bento-cell flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Siren className="w-4 h-4 text-coral" />
                <span className="font-bold text-[14px]">Buat Eskalasi</span>
              </div>
              <ErrorText>{error}</ErrorText>
              <SuccessText>{success}</SuccessText>
              {!event.evidence && <ErrorText>Eskalasi butuh evidence; belum tersedia untuk deteksi ini.</ErrorText>}
              <Select required value={instansiTujuanId} onChange={(e) => setInstansiTujuanId(e.target.value)}>
                <option value="">Pilih instansi tujuan</option>
                {instansiList?.map((i) => (
                  <option key={i.id} value={i.id}>{i.nama} &middot; {i.wilayah}</option>
                ))}
              </Select>
              <Textarea rows={3} value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan (opsional)" />
              <PrimaryButton type="submit" disabled={loading || !event.evidence}>
                {loading ? "Mengirim..." : "Kirim Eskalasi"}
              </PrimaryButton>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
