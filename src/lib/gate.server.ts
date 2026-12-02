// Server-only gate helpers. Never import statically from client-reachable code:
// node:crypto must stay out of the browser bundle.
import { createHash, timingSafeEqual } from "node:crypto";

// Hash both sides to equal-length digests first: timingSafeEqual throws on a
// length mismatch, and the raw length itself would leak through timing.
export function passwordMatches(input: string, expected: string): boolean {
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}
