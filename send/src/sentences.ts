import { ApiError } from "./site.ts";

const SENTENCES: Record<string, string> = {
  BAD_ANSWER: "PATCH SHELF gave an answer that this extension cannot read.",
  BAD_REQUEST: "PATCH SHELF did not accept the request. Try again, or update the extension.",
  FORBIDDEN: "PATCH SHELF refused the request of this computer. Update the extension, then try again.",
  NOT_FOUND: "That patch is no longer on PATCH SHELF. Press Try again and choose another one.",
  HAS_CLIP: "The sound of that patch has changed. Press Try again to decide about it.",
  RECONNECT_NEEDED: "This computer may not change your patches yet. Press Try again and connect again.",
  SYNTH_UNKNOWN: "PATCH SHELF does not know this synth. Press Try again and choose another synth.",
  NOT_CONNECTED: "PATCH SHELF no longer accepts this computer.",
  PATCH_LIMIT: "Your plan has no room for one more patch. Delete a patch on patchshelf.com or change your plan, then try again.",
  PRIVATE_LIMIT:
    "Your plan has no room for one more private patch. Delete a private patch or make one public on patchshelf.com, or change your plan, then try again.",
  CLIP_LIMIT: "Your plan has no room for one more audio clip. Remove a clip on patchshelf.com or change your plan, then try again.",
  CLIP_STORAGE_FULL: "Your audio clips use all of your storage. Remove a clip on patchshelf.com, then try again.",
  CLIP_TOO_BIG: "The sound file is too large for PATCH SHELF. Send a shorter clip.",
};

export function sentenceForCode(error: unknown, localAddress = ""): string {
  if (!(error instanceof ApiError)) return "Something went wrong in the extension. Try again.";
  const { code, retryAfter } = error;
  const at = localAddress && ` at ${localAddress}`;
  if (code === "OFFLINE") return `This computer has no internet connection${at && ` to PATCH SHELF${at}`}.`;
  if (code === "NETWORK") return `PATCH SHELF does not answer${at}.`;
  if (code === "RATE_LIMITED" || code === "HTTP_429") {
    const minutes = retryAfter ? Math.ceil(retryAfter / 60) : 0;
    const wait = !minutes ? "a few minutes" : minutes === 1 ? "1 minute" : `${minutes} minutes`;
    return `You sent too many requests to PATCH SHELF. Wait ${wait}, then try again.`;
  }
  if (SENTENCES[code]) return SENTENCES[code];
  if (code.startsWith("CLIP_")) return `PATCH SHELF did not accept the sound file (${code}). Try another clip.`;
  return `PATCH SHELF answered with an error (${code}).`;
}
