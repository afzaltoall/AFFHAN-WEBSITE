/**
 * The winners' opening, in seconds from the page's first paint (the owner, 2026-12-01: "ticket maari katuvom ... oru
 * animative opening"). The page's CSS runs it (TripWinnersExperience hands each ticket its moments), and the canvas
 * behind it (Celebration) keeps to the same clock: a burst of light behind each ticket as it turns face up, then the
 * finale once all five are.
 *
 *   0.22  "Congratulations" is written in, in gold
 *   0.95  the five tickets rise face down (their gold backs) into a deck in the middle
 *   1.60  they are dealt to their seats, seat 1 first
 *   2.45  they turn face up one after another, each lit as it lands
 *   4.20  the lines under them
 *   4.35  the finale: confetti from both corners, fireworks at a computer's sides
 */
export const OPENING = {
  deck: 0.95,
  deal: 1.6,
  dealStep: 0.12,
  dealFor: 0.7,
  flip: 2.45,
  flipStep: 0.28,
  flipFor: 0.8,
  end: 4.2,
  finale: 4.35,
} as const;

/** When ticket `i` (seat i + 1) leaves the deck for its seat. */
export const dealAt = (i: number): number => OPENING.deal + i * OPENING.dealStep;

/** When ticket `i` (seat i + 1) starts turning face up. */
export const flipAt = (i: number): number => OPENING.flip + i * OPENING.flipStep;
