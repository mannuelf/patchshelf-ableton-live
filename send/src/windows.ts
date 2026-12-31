import { randomBytes } from "node:crypto";
import { renderSVG } from "uqr";
import { closeWindowScript } from "../../shared/close-window.ts";
import type { Desktop } from "../../shared/desktop.ts";
import { inlineJson, serveLocalPage, type LocalPage } from "../../shared/local-page.ts";
import { sentenceForCode } from "./sentences.ts";
import { orderPatches, warnings, type OwnPatch } from "./patches.ts";
import { ApiError, type Code, type Site, type Synth } from "./site.ts";
import type { Store } from "./store.ts";

export interface Pages {
  main: string;
  outcome: string;
  style: string;
  logo: string;
}

export interface Target {
  id: string;
  title: string;
  replaces: number | null;
}

export interface Choice {
  title: string;
  synth: Synth;
  target?: Target;
}

export interface Windows {
  pages: Pages;
  site: Site;
  store: Store;
  desktop: Desktop;
  version: string;
  localAddress: string;
  show(url: string, width: number, height: number): Promise<string>;
}

const WIDTH = 480;
const HEIGHT = 620;
export const TITLE_LIMIT = 80;

export const cleanTitle = (title: string) => title.replace(/\p{Cc}+/gu, " ").trim().slice(0, TITLE_LIMIT).trim();

const qrCode = (address: string) => renderSVG(address, { border: 4, whiteColor: "#fff", blackColor: "#000" });

async function showPage({ pages, site, show, version, localAddress, desktop }: Windows, page: string, data: object, answers: LocalPage["answers"]) {
  const nonce = randomBytes(16).toString("base64");
  const policy = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src data: ${site.origin}; connect-src 'self'; base-uri 'none'; form-action 'none'`;
  const html = page
    .replace("__POLICY__", () => policy)
    .replaceAll("__NONCE__", () => nonce)
    .replace("__STYLE__", () => pages.style)
    .replace("__CLOSE_WINDOW__", () => closeWindowScript)
    .replace("__DATA__", () =>
      inlineJson({ logo: pages.logo, version, localTest: Boolean(localAddress), revealLabel: desktop.revealLabel, ...data }),
    );
  const served = await serveLocalPage({ html, answers });
  try {
    return await show(served.url, WIDTH, HEIGHT);
  } finally {
    served.close();
  }
}

type MainRequest = { mode: "send"; title: string; clipName: string; askAgain?: string } | { mode: "connect"; notice: string };

export async function mainWindow(windows: Windows, request: MainRequest): Promise<Choice | "connected" | undefined> {
  const { site, store, desktop, localAddress } = windows;
  const trouble = (error: ApiError) => ({ note: sentenceForCode(error, localAddress), wait: error.retryAfter });
  const known = new Map((await store.recent()).map((synth) => [synth.path, synth]));
  let code: Code | undefined;
  let verify = "";
  let choice: Choice | undefined;
  const listed = new Map<string, OwnPatch>();
  const clipName = request.mode === "send" ? request.clipName : "";
  const closing = new AbortController();
  const { signal } = closing;

  const signedIn = async <T>(work: (token: string) => Promise<T>) => {
    const connection = await store.connection();
    if (!connection) return { connect: true };
    try {
      return await work(connection.token);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.code !== "NOT_CONNECTED") return trouble(error);
      await store.forget();
      return { connect: true, ...trouble(error) };
    }
  };

  const answers: LocalPage["answers"] = {
    async state() {
      const connection = await store.connection();
      if (!connection) return { step: "connect" };
      return { step: "form", name: connection.name, recent: await store.recent() };
    },
    async code() {
      try {
        code = await site.connect(signal);
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        return trouble(error);
      }
      verify = site.own(code.verify_url) ?? `${site.origin}/connect`;
      const letters = code.user_code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      return {
        code: `${letters.slice(0, 4)}-${letters.slice(4)}`,
        address: verify.replace(/^https?:\/\//, ""),
        qr: qrCode(verify),
        expiresIn: code.expires_in,
        interval: code.interval,
      };
    },
    async poll() {
      if (!code) return { state: "expired" };
      try {
        const { token, name } = await site.token(code.device_code, signal);
        const before = await store.connection();
        await store.connect({ token, name });
        code = undefined;
        if (before) await site.disconnect(before.token).catch((error) => console.warn("The old connection stays on the account.", String(error)));
        return { state: "connected" };
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (error.code === "PENDING") return { state: "pending" };
        if (error.code === "DENIED") return { state: "denied" };
        if (error.code === "EXPIRED") return { state: "expired" };
        return { state: "trouble", ...trouble(error) };
      }
    },
    browser: async () => (await desktop.open(verify || `${site.origin}/connect`), {}),
    account: () =>
      signedIn(async (token) => {
        const { name } = await site.me(token, signal);
        await store.connect({ token, name });
        return { name };
      }),
    synths: (body) =>
      signedIn(async (token) => {
        const { words } = JSON.parse(body) as { words: string };
        const recent = words ? [] : await store.recent();
        if (!words && !recent.length) return { synths: [] };
        const synths = words
          ? await site.search(words, token, signal)
          : await site.lookUp(recent.map(({ path }) => path), token, signal);
        for (const synth of synths) known.set(synth.path, synth);
        if (words) return { synths };
        await store.refresh(synths);
        return { synths: await store.recent() };
      }),
    async disconnect() {
      const connection = await store.connection();
      if (!connection) return {};
      const removed = await site.disconnect(connection.token).then(
        () => true,
        () => false,
      );
      await store.forget();
      return removed
        ? {}
        : { note: `This computer is disconnected. PATCH SHELF did not answer, so also remove it on your account page at ${site.origin}/me.` };
    },
    patches: (body) =>
      signedIn(async (token) => {
        const synth = known.get((JSON.parse(body) as { synth: string }).synth);
        if (!synth) return { note: "Choose a synth." };
        try {
          const patches = orderPatches(await site.patches(synth.path, token, signal), clipName);
          for (const patch of patches) listed.set(patch.id, patch);
          return { patches: patches.map((patch) => ({ ...patch, ...warnings(patch.visibility) })) };
        } catch (error) {
          if (error instanceof ApiError && error.code === "RECONNECT_NEEDED") return { reconnect: true };
          throw error;
        }
      }),
    async send(body) {
      const sent = JSON.parse(body) as { title: string; synth: string; patch?: string; replace?: boolean };
      const synth = known.get(sent.synth);
      const title = cleanTitle(String(sent.title));
      if (!synth || !title) return { note: "Give a name and choose a synth." };
      const patch = sent.patch === undefined ? undefined : listed.get(sent.patch);
      if (sent.patch !== undefined && !patch) return { note: "Choose one of your patches." };
      choice = { title, synth, ...(patch && { target: { id: patch.id, title: patch.title, replaces: sent.replace === true ? patch.seconds : null } }) };
      await store.used(synth);
      return {};
    },
  };

  const result = await showPage(windows, windows.pages.main, request, answers).finally(() => closing.abort());
  if (request.mode === "connect") return (await store.connection()) ? "connected" : undefined;
  return result === "send" ? choice : undefined;
}

export interface SavedView {
  title: string;
  synth: Synth;
  editUrl: string | null;
  notes: string[];
}

export async function savedWindow(windows: Windows, { title, synth, editUrl, notes }: SavedView): Promise<void> {
  const data = { kind: "saved", title, synth, notes, qr: editUrl ? qrCode(editUrl) : "" };
  await showPage(windows, windows.pages.outcome, data, {
    browser: async () => (await windows.desktop.open(editUrl ?? windows.site.origin), {}),
  });
}

export interface AddedView {
  title: string;
  synth: Synth;
  url: string | null;
  notes: string[];
}

export async function addedWindow(windows: Windows, { title, synth, url, notes }: AddedView): Promise<void> {
  await showPage(windows, windows.pages.outcome, { kind: "added", title, synth, notes }, {
    browser: async () => (await windows.desktop.open(url ?? windows.site.origin), {}),
  });
}

export interface FailedView {
  heading: string;
  sentence: string;
  file?: string;
}

export async function failedWindow(windows: Windows, { heading, sentence, file }: FailedView): Promise<"retry" | "close"> {
  const data = { kind: "failed", heading, sentence, file: file ?? "" };
  const result = await showPage(windows, windows.pages.outcome, data, {
    reveal: async () => (file && (await windows.desktop.reveal(file)), {}),
  });
  return result === "retry" ? "retry" : "close";
}
