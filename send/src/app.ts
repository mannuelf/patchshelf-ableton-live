import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { initialize, type ActivationContext, type ArrangementSelection, type Handle } from "@ableton-extensions/sdk";
import type { Desktop } from "../../shared/desktop.ts";
import { sentenceFor } from "../../src/errors.ts";
import { Cancelled, exportAudio, storageOf, withProgress, type Result } from "../../src/export.ts";
import { MAX_SECONDS, MIN_SECONDS } from "../../src/length.ts";
import { clipSource, selectionSource, type Source } from "../../src/source.ts";
import { sentenceForCode } from "./sentences.ts";
import { ApiError, siteClient, type Saved } from "./site.ts";
import { openStore } from "./store.ts";
import { addedWindow, cleanTitle, failedWindow, mainWindow, savedWindow, type Pages, type Windows } from "./windows.ts";

export const MENU_TEXT = "Send clip…";
const EXPORT_PERCENT = 70;
const SENDING = "Sending to PATCH SHELF…";
const CHOOSE_AGAIN = new Set(["SYNTH_UNKNOWN", "NOT_FOUND", "HAS_CLIP", "RECONNECT_NEEDED"]);

export interface Config {
  site: string;
  commandPrefix: string;
  pages: Pages;
  desktop: Desktop;
  system: string;
  version: string;
  localTest: boolean;
}

export function startApp(activation: ActivationContext, config: Config) {
  const { commandPrefix, pages, desktop, version } = config;
  const context = initialize(activation, "1.0.0");
  const site = siteClient(config.site, `PATCH-SHELF-Live/${version} (${config.system})`);
  const localAddress = config.localTest ? site.origin : "";
  let running: Promise<void> | undefined;

  const connect = async (windows: Windows, notice: string) => (await mainWindow(windows, { mode: "connect", notice })) === "connected";

  const choose = async (windows: Windows, title: string, clipName: string, askAgain?: string) => {
    const chosen = await mainWindow(windows, { mode: "send", title, clipName, askAgain });
    return chosen === "connected" ? undefined : chosen;
  };

  const send = async (windows: Windows, directory: string, source: Source) => {
    const clipName = cleanTitle(source.name);
    let choice = await choose(windows, clipName || "New sound", clipName);
    if (!choice) return;
    const requestId = randomUUID();
    let clip: Result | undefined;

    const deliver = () =>
      withProgress(context, SENDING, async (update, signal): Promise<Pick<Saved, "url"> & Partial<Saved>> => {
        clip ??= await exportAudio(directory, source, (text, percent) => update(text, Math.round((percent * EXPORT_PERCENT) / 100)), signal);
        const connection = await windows.store.connection();
        let shown = EXPORT_PERCENT;
        let updates = update(SENDING, shown);
        await updates;
        if (signal.aborted) throw new Cancelled();
        if (!connection) throw new ApiError("NOT_CONNECTED");
        const sound = { audio: clip.mp3, seconds: Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, clip.seconds)), requestId };
        const onSent = (share: number) => {
          const percent = Math.round(EXPORT_PERCENT + share * 28);
          if (percent === shown) return;
          shown = percent;
          updates = updates.then(() => update(SENDING, percent));
        };
        const { title, synth, target } = choice!;
        const answer = target
          ? await site.addSound(connection.token, target.id, sound, target.replaces, signal, onSent)
          : await site.upload(connection.token, { ...sound, title, synth: synth.path }, signal, onSent);
        await updates;
        return answer;
      });

    for (;;) {
      let failure: unknown;
      try {
        const saved = await deliver();
        await unlink(clip!.file).catch((error) => console.warn("The MP3 stays in the storage folder.", error));
        const { synth, target, title } = choice;
        if (target) await addedWindow(windows, { title: target.title, synth, url: site.own(saved.url), notes: clip!.notes });
        else await savedWindow(windows, { title, synth, editUrl: site.own(saved.edit_url), notes: clip!.notes });
        return;
      } catch (error) {
        failure = error;
      }

      if (!clip) {
        if (failure instanceof Cancelled) return;
        throw failure;
      }
      const code = failure instanceof ApiError ? failure.code : "";
      console.error("The sound was not sent.", failure instanceof Cancelled ? "Cancelled." : code || failure);
      let sentence =
        failure instanceof Cancelled
          ? choice.target
            ? "You stopped the upload, but the patch may already have the sound. Try again cannot add it twice."
            : "You stopped the upload, but PATCH SHELF may already have made the patch. Try again cannot make a second one."
          : sentenceForCode(failure, localAddress);
      if (code === "NOT_CONNECTED") {
        await windows.store.forget();
        if (await connect(windows, "PATCH SHELF no longer accepts this computer, and your sound is kept.")) {
          sentence = "This computer is connected again. Press Try again to send your sound.";
        }
      }
      if ((await failedWindow(windows, { heading: "Not sent yet", sentence, file: clip.file })) !== "retry") return;
      if (!(await windows.store.connection()) && !(await connect(windows, "Connect this computer to send your sound."))) {
        await failedWindow(windows, {
          heading: "Not sent",
          sentence: "This computer is not connected, so the sound was not sent.",
          file: clip.file,
        });
        return;
      }
      if (CHOOSE_AGAIN.has(code)) {
        if (code === "SYNTH_UNKNOWN") await windows.store.drop(choice.synth.path);
        choice = await choose(windows, choice.title, clipName, code === "HAS_CLIP" ? choice.target?.id : undefined);
        if (!choice) return;
      }
    }
  };

  const run = async (makeSource: () => Source) => {
    let windows: Windows | undefined;
    try {
      const directory = storageOf(context);
      windows = {
        pages,
        site,
        store: openStore(directory),
        desktop,
        version,
        localAddress,
        show: (url, width, height) => context.ui.showModalDialog(url, width, height),
      };
      await windows.store.removeOldSounds();
      await send(windows, directory, makeSource());
    } catch (error) {
      console.error(error);
      if (windows) {
        await failedWindow(windows, { heading: "Not sent", sentence: sentenceFor(error) }).catch((dialogError) =>
          console.error(dialogError),
        );
      }
    }
  };

  const start = (makeSource: () => Source) => {
    running ??= run(makeSource).finally(() => (running = undefined));
  };

  const clipCommand = `${commandPrefix}.sendClip`;
  const selectionCommand = `${commandPrefix}.sendSelection`;
  context.commands.registerCommand(clipCommand, (handle) => start(() => clipSource(context, handle as Handle)));
  context.commands.registerCommand(selectionCommand, (selection) =>
    start(() => selectionSource(context, selection as ArrangementSelection)),
  );
  for (const [scope, command] of [
    ["AudioClip", clipCommand],
    ["AudioTrack.ArrangementSelection", selectionCommand],
  ] as const) {
    context.ui.registerContextMenuAction(scope, MENU_TEXT, command).catch((error) => console.error(error));
  }

  return { idle: async () => running };
}
