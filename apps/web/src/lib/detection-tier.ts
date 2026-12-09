/** Shared between Mode Fokus and the CCTV list's live card overlay. Three tiers:
 * green "aman" below INDICATION_THRESHOLD, amber "indikasi kemiripan" up to the admin-editable
 * "ambang mirip" (SystemSetting.detectionReportThreshold), coral "mirip" from there on. The photo
 * is only saved from the separate, slightly higher "ambang simpan foto"
 * (SystemSetting.detectionMatchThreshold, see apps/api/src/routes/detections.ts), so a face sitting
 * exactly on the "mirip" line is not captured. */
export interface DetectionTier {
  color: string;
  soft: string;
  label: string;
}

/** Below this two different people routinely score, so it says nothing about who someone is. */
export const INDICATION_THRESHOLD = 0.2;

/** Where the amber tier starts: never above the "mirip" line an admin may have set lower. */
export function indicationFloor(similarThreshold: number): number {
  return Math.min(INDICATION_THRESHOLD, similarThreshold);
}

export function tierFor(confidence: number, similarThreshold: number): DetectionTier {
  if (confidence >= similarThreshold) return { color: "var(--color-coral)", soft: "var(--color-coral-soft)", label: "MIRIP" };
  if (confidence >= indicationFloor(similarThreshold)) {
    return { color: "var(--color-amber)", soft: "var(--color-amber-soft)", label: "INDIKASI KEMIRIPAN" };
  }
  return { color: "var(--color-safe)", soft: "var(--color-safe-soft)", label: "AMAN" };
}

const percent = (value: number) => Math.round(value * 100);

/** Legend lines for the three tiers, in the order they are drawn. */
export function tierLegend(similarThreshold: number, saveThreshold: number): { color: string; label: string }[] {
  const floor = indicationFloor(similarThreshold);
  const legend = [{ color: "var(--color-safe)", label: `< ${percent(floor)}% — aman` }];
  if (floor < similarThreshold) {
    legend.push({ color: "var(--color-amber)", label: `${percent(floor)}–${percent(similarThreshold)}% — indikasi kemiripan` });
  }
  const saved = saveThreshold > similarThreshold ? ` · foto disimpan mulai ${percent(saveThreshold)}%` : " · foto disimpan";
  legend.push({ color: "var(--color-coral)", label: `≥ ${percent(similarThreshold)}% — mirip${saved}` });
  return legend;
}
