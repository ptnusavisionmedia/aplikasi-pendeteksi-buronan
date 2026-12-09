export interface NamedMatch {
  buronanId: string;
  nama: string;
  confidence: number;
}

/**
 * Mesin deteksi selalu mengembalikan wajah terdekat, semirip apa pun. Yang boleh disebut kandidat
 * hanya yang mencapai ambang laporan, masih ada di database, satu per buronan, terkuat lebih dulu.
 */
export function rankMatches(
  candidates: { buronanId: string; confidence: number }[],
  names: Map<string, string>,
  minConfidence: number
): NamedMatch[] {
  const seen = new Set<string>();
  const matches: NamedMatch[] = [];
  for (const candidate of [...candidates].sort((a, b) => b.confidence - a.confidence)) {
    const nama = names.get(candidate.buronanId);
    if (candidate.confidence < minConfidence || nama === undefined || seen.has(candidate.buronanId)) continue;
    seen.add(candidate.buronanId);
    matches.push({ buronanId: candidate.buronanId, nama, confidence: candidate.confidence });
  }
  return matches;
}
