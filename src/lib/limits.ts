// Shared client/server letter limit (UTF-8 bytes) and its German message.
export const MAX_LETTER_BYTES = 18_000;
export const LETTER_TOO_LONG =
  "Der Brief ist zu lang für die Prüfung. Bitte auf den relevanten Behandlungsteil kürzen (Text wird nicht automatisch gekürzt).";
export const letterBytes = (s: string) => new TextEncoder().encode(s).length;
