import 'package:flutter/material.dart';
import '../core/theme.dart';

/// One face the detection engine is currently tracking on a live CCTV feed — mirrors
/// apps/web/src/lib/use-live-detection.ts `DetectedFace`. `bbox` is `[x0, y0, x1, y1]`,
/// normalized 0..1 against the video frame, so it can be positioned against any render size
/// (card thumbnail or full-screen Mode Fokus) without knowing the stream's native resolution.
class DetectedFace {
  final List<double> bbox;
  final double confidence;
  final double ageSeconds;

  /// True bila kotaknya badan, bukan wajah: orang yang wajahnya tadi cocok dan masih diikuti
  /// walau wajahnya tidak terlihat. `confidence` saat itu adalah skor wajah yang tadi.
  final bool tracked;

  /// Penanda "berdiam" berbasis aturan (bukan ML, tanpa eskalasi otomatis): berapa detik wajah ini
  /// sudah berada kira-kira di tempat yang sama, setelah melewati batas dari mesin deteksi.
  final double? loiterSeconds;

  const DetectedFace({
    required this.bbox,
    required this.confidence,
    required this.ageSeconds,
    this.tracked = false,
    this.loiterSeconds,
  });

  factory DetectedFace.fromJson(Map<String, dynamic> json) {
    final rawBbox = (json['bbox'] as List).map((e) => (e as num).toDouble()).toList();
    return DetectedFace(
      bbox: rawBbox,
      confidence: (json['confidence'] as num).toDouble(),
      ageSeconds: (json['ageSeconds'] as num?)?.toDouble() ?? 0,
      tracked: json['tracked'] as bool? ?? false,
      loiterSeconds: (json['loiterSeconds'] as num?)?.toDouble(),
    );
  }
}

/// Di bawah ini dua orang berbeda pun biasa mendapat skor, jadi tidak berarti apa-apa.
const indicationThreshold = 0.2;

/// Awal tingkat kuning: tidak pernah di atas "ambang mirip" yang bisa disetel admin lebih rendah.
double indicationFloor(double similarThreshold) =>
    similarThreshold < indicationThreshold ? similarThreshold : indicationThreshold;

/// Tiga tingkat, sama dengan apps/web/src/lib/detection-tier.ts: hijau (aman) di bawah
/// [indicationThreshold], kuning (indikasi kemiripan) sampai "ambang mirip"
/// (SystemSetting.detectionReportThreshold), merah (mirip) dari situ ke atas. Foto baru disimpan
/// mulai "ambang simpan foto" (SystemSetting.detectionMatchThreshold) yang sedikit lebih tinggi.
Color tierColorFor(double confidence, double similarThreshold) {
  if (confidence >= similarThreshold) return AppColors.coral;
  if (confidence >= indicationFloor(similarThreshold)) return AppColors.amber;
  return AppColors.safe;
}

/// Teks tingkat di label kotak Mode Fokus — sama dengan `tierFor(...).label` di web.
String tierLabelFor(double confidence, double similarThreshold) {
  if (confidence >= similarThreshold) return 'MIRIP';
  if (confidence >= indicationFloor(similarThreshold)) return 'INDIKASI KEMIRIPAN';
  return 'AMAN';
}
