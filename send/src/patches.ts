export interface OwnPatch {
  id: string;
  title: string;
  visibility: string;
  seconds: number | null;
}

export function warnings(visibility: string) {
  if (visibility === "public") {
    return { warning: "This patch is public. Everybody can hear the sound.", replaceWarning: "This patch is public. Everybody can hear the new sound." };
  }
  if (visibility === "unlisted") {
    return { warning: "People with the link can hear the sound.", replaceWarning: "People with the link can hear the sound." };
  }
  return { warning: "", replaceWarning: "" };
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function typingErrors(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length]!;
}

const allowedErrors = (length: number) => (length < 5 ? 0 : length < 8 ? 1 : 2);

export function orderPatches(patches: OwnPatch[], clipName: string): OwnPatch[] {
  const ordered = [...patches].sort((a, b) => Number(a.seconds !== null) - Number(b.seconds !== null));
  const wanted = plain(clipName);
  if (!wanted) return ordered;
  let best: OwnPatch | undefined;
  let least = allowedErrors(wanted.length) + 1;
  for (const patch of ordered) {
    const title = plain(patch.title);
    if (Math.abs(title.length - wanted.length) >= least) continue;
    const errors = typingErrors(wanted, title);
    if (errors < least) [best, least] = [patch, errors];
  }
  return best ? [best, ...ordered.filter((patch) => patch !== best)] : ordered;
}
