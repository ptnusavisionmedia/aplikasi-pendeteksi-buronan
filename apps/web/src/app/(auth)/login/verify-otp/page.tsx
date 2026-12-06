"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Check, Copy, ShieldCheck } from "lucide-react";
import { apiClient, apiErrorMessage } from "@/lib/api-client";
import { useAuthStore } from "@/store/auth-store";
import { Field, Input, PrimaryButton, ErrorText } from "@/components/form";

interface OtpSetup {
  secret: string;
  otpauthUrl: string;
}

function readOtpSetup(): OtpSetup | null {
  try {
    const parsed = JSON.parse(sessionStorage.getItem("pendingOtpSetup") ?? "null");
    return parsed?.secret && parsed?.otpauthUrl ? parsed : null;
  } catch {
    return null;
  }
}

export default function VerifyOtpPage() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [otpSetup, setOtpSetup] = useState<OtpSetup | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const token = sessionStorage.getItem("pendingToken");
    if (!token) {
      router.replace("/login");
      return;
    }
    setPendingToken(token);
    setOtpSetup(readOtpSetup());
  }, [router]);

  useEffect(() => {
    if (!otpSetup) return;
    let cancelled = false;
    QRCode.toDataURL(otpSetup.otpauthUrl, { width: 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        // QR gagal dirender — secret teks di bawahnya tetap bisa dipakai untuk input manual.
      });
    return () => {
      cancelled = true;
    };
  }, [otpSetup]);

  async function copySecret() {
    if (!otpSetup) return;
    try {
      await navigator.clipboard.writeText(otpSetup.secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard diblokir browser — secret tetap terlihat untuk disalin manual.
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingToken) return;
    setError(null);
    setLoading(true);
    try {
      const { data } = await apiClient.post("/auth/login/verify-otp", { pendingToken, otp });
      const me = await apiClient.get("/auth/me", { headers: { Authorization: `Bearer ${data.token}` } });
      sessionStorage.removeItem("pendingOtpSetup");
      if (me.data.role !== "ADMIN") {
        setError("Akun User hanya bisa dipakai di aplikasi mobile. Dashboard web khusus Admin.");
        return;
      }
      const rememberMe = sessionStorage.getItem("pendingRememberMe") !== "false";
      setSession(data.token, me.data, rememberMe);
      sessionStorage.removeItem("pendingToken");
      sessionStorage.removeItem("pendingRememberMe");
      router.push("/dashboard");
    } catch (err) {
      setError(apiErrorMessage(err, "Kode OTP salah atau kedaluwarsa"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div>
        <h1 className="text-[18px] font-extrabold tracking-tight">
          {otpSetup ? "Aktifkan Verifikasi Dua Faktor" : "Verifikasi Dua Faktor"}
        </h1>
        <p className="text-muted text-[12.5px] mt-1">
          {otpSetup
            ? "Akun Admin wajib memakai 2FA. Lakukan sekali saja, lalu masukkan kode untuk menyelesaikan login."
            : "Masukkan 6 digit kode dari aplikasi autentikator Anda."}
        </p>
      </div>
      <ErrorText>{error}</ErrorText>

      {otpSetup && (
        <div className="flex flex-col gap-3 rounded-2xl border border-line p-3.5">
          <ol className="list-decimal pl-4 text-[12.5px] text-muted flex flex-col gap-1">
            <li>Pasang Google Authenticator atau Authy di ponsel Anda.</li>
            <li>Pindai kode QR di bawah, atau masukkan kunci secara manual.</li>
            <li>Masukkan 6 digit kode yang muncul di aplikasi.</li>
          </ol>
          <div className="flex justify-center">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt="Kode QR untuk aplikasi autentikator"
                width={220}
                height={220}
                className="w-[220px] max-w-full h-auto rounded-xl bg-white p-1.5"
              />
            ) : (
              <div className="w-[220px] max-w-full aspect-square rounded-xl bg-white/60 animate-pulse" />
            )}
          </div>
          <div>
            <div className="text-[11.5px] font-semibold text-muted mb-1">Kunci manual</div>
            <div className="flex items-center gap-2">
              <code className="flex-1 min-w-0 break-all rounded-xl border border-line px-3 py-2 text-[12.5px] tabular select-all">
                {otpSetup.secret}
              </code>
              <button
                type="button"
                onClick={copySecret}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-[12.5px] font-semibold hover:text-primary transition-colors"
                aria-label="Salin kunci manual"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? "Tersalin" : "Salin"}
              </button>
            </div>
          </div>
        </div>
      )}

      <Field label="Kode OTP">
        <Input
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={otp}
          onChange={(e) => setOtp(e.target.value)}
          placeholder="000000"
          className="tabular tracking-[0.3em] text-center text-[16px]"
        />
      </Field>
      <PrimaryButton type="submit" disabled={loading || !pendingToken}>
        <ShieldCheck className="w-4 h-4" />
        {loading ? "Memverifikasi..." : otpSetup ? "Aktifkan & Masuk" : "Verifikasi"}
      </PrimaryButton>
    </form>
  );
}
