import { initialize, type ActivationContext, type ArrangementSelection, type Handle } from "@ableton-extensions/sdk";
import { errorDialog, resultDialog, type Dialog } from "./dialog.ts";
import { sentenceFor } from "./errors.ts";
import { runExport } from "./export.ts";
import { clipSource, selectionSource, type Source } from "./source.ts";

const TITLE = "Test: export clip for PATCH SHELF";
const CLIP_COMMAND = "patchshelf.exportClip";
const SELECTION_COMMAND = "patchshelf.exportSelection";

export function activate(activation: ActivationContext): void {
  const context = initialize(activation, "1.0.0");
  const show = ({ url, width, height }: Dialog) => context.ui.showModalDialog(url, width, height);

  const run = async (source: () => Source) => {
    try {
      const result = await runExport(context, source());
      if (result) await show(resultDialog(result));
    } catch (error) {
      console.error(error);
      await show(errorDialog(sentenceFor(error))).catch((dialogError) => console.error(dialogError));
    }
  };

  context.commands.registerCommand(CLIP_COMMAND, (handle) => void run(() => clipSource(context, handle as Handle)));
  context.commands.registerCommand(SELECTION_COMMAND, (selection) =>
    void run(() => selectionSource(context, selection as ArrangementSelection)),
  );

  for (const [scope, command] of [
    ["AudioClip", CLIP_COMMAND],
    ["AudioTrack.ArrangementSelection", SELECTION_COMMAND],
  ] as const) {
    context.ui.registerContextMenuAction(scope, TITLE, command).catch((error) => console.error(error));
  }
}
