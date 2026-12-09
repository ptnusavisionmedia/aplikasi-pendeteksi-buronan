/** How much higher a CCTV match must score to be saved when the detection engine reports that the
 * face looks like the other sex, or a generation older or younger, than the enrolled photo it
 * matched. That report is a model's guess, so it raises the bar rather than rejecting outright. */
export const DEMOGRAPHIC_MISMATCH_MARGIN = 0.1;

/** The score a CCTV match needs before it is stored with its photo. */
export function requiredConfidence(saveThreshold: number, demographicMismatch = false): number {
  return demographicMismatch ? Math.min(1, saveThreshold + DEMOGRAPHIC_MISMATCH_MARGIN) : saveThreshold;
}
