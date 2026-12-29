import {
  AudioClip,
  AudioTrack,
  ClipSlot,
  DataModelObject,
  TakeLane,
  type ArrangementSelection,
  type ClipLoopSettings,
  type ExtensionContext,
  type Handle,
  type WarpMarker,
} from "@ableton-extensions/sdk";
import { unlink } from "node:fs/promises";
import { UserError } from "./errors.ts";
import { renderEnd } from "./length.ts";

type Context = ExtensionContext<"1.0.0">;
type Track = AudioTrack<"1.0.0">;
type Clip = AudioClip<"1.0.0">;

export const TEMP_TRACK_NAME = "PATCH SHELF temporary (delete me)";

export interface Rendered {
  path: string;
  notes: string[];
  capped?: boolean;
}

export interface Source {
  kind: string;
  name: string;
  isLoop: boolean;
  render(step: Step): Promise<Rendered>;
}

export interface Step {
  <T>(label: string, work: () => T | Promise<T>): Promise<T>;
  always<T>(label: string, work: () => Promise<T>): Promise<T>;
}

async function host<T>(failure: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    console.error(failure, error);
    throw new UserError(failure);
  }
}

async function renderRange(context: Context, track: Track, start: number, end: number) {
  const range = renderEnd(start, end, context.application.song.tempo);
  const path = await host("Live could not render the audio of this track.", () =>
    context.resources.renderPreFxAudio(track, start, range.end),
  );
  return { path, capped: range.capped };
}

export function clipSource(context: Context, handle: Handle): Source {
  const clip = context.getObjectFromHandle(handle, AudioClip);
  const parent = clip.parent;
  if (parent instanceof ClipSlot) return sessionSource(context, clip);
  if (parent instanceof AudioTrack) return arrangementClipSource(context, clip, parent);
  if (parent instanceof TakeLane) {
    throw new UserError("This clip is on a take lane, and Live can only render the main lane of a track. Move the clip to the main lane and try again.");
  }
  throw new UserError("This extension cannot find the track of this clip.");
}

function arrangementClipSource(context: Context, clip: Clip, track: Track): Source {
  if (clip.muted) throw new UserError("This clip is muted. Unmute it and try again.");
  const start = clip.startTime;
  const end = clip.endTime;
  let isLoop = false;
  if (clip.looping && clip.startMarker >= clip.loopStart) {
    const loops = (end - start) / (clip.loopEnd - clip.loopStart);
    isLoop = Math.round(loops) >= 1 && Math.abs(loops - Math.round(loops)) < 1e-6;
  }
  return {
    kind: `Arrangement clip, ${clip.looping ? "looped" : "not looped"}, ${clip.warping ? "warped" : "not warped"}`,
    name: clip.name,
    isLoop,
    async render(step) {
      const rendered = await step("Render", () => renderRange(context, track, start, end));
      const notes = clip.looping && !isLoop ? ["The clip is not a whole number of loops long, so it counts as a sound that is not a loop."] : [];
      return { ...rendered, notes };
    },
  };
}

export function selectionSource(context: Context, selection: ArrangementSelection): Source {
  const lanes = selection.selected_lanes.map((lane) => context.getObjectFromHandle(lane, DataModelObject));
  const [track, ...others] = lanes.filter((lane): lane is Track => lane instanceof AudioTrack);
  if (!track) throw new UserError("Select a time range on the main lane of one audio track.");
  if (others.length) throw new UserError("The selection covers more than one audio track. Select a time range on one audio track only.");
  const { time_selection_start: start, time_selection_end: end } = selection;
  if (!(end > start)) throw new UserError("The time selection is empty.");
  return {
    kind: "Arrangement time selection",
    name: track.name,
    isLoop: false,
    async render(step) {
      return { ...(await step("Render", () => renderRange(context, track, start, end))), notes: [] };
    },
  };
}

function sessionLoopSettings(clip: Clip): ClipLoopSettings {
  if (clip.looping) {
    const loopStart = clip.loopStart;
    const loopEnd = clip.loopEnd;
    return { looping: true, startMarker: loopStart, endMarker: loopEnd, loopStart, loopEnd };
  }
  const startMarker = clip.startMarker;
  const endMarker = clip.endMarker;
  return { looping: false, startMarker, endMarker, loopStart: startMarker, loopEnd: endMarker };
}

const close = (a: number, b: number) => Math.abs(a - b) < 1e-4;

function sameWarpMarkers(a: WarpMarker[], b: WarpMarker[]): boolean {
  return a.length === b.length && a.every((marker, i) => close(marker.sampleTime, b[i]!.sampleTime) && close(marker.beatTime, b[i]!.beatTime));
}

function copyDifferences(source: Clip, copy: Clip, wanted: ClipLoopSettings): string[] {
  const notes = ["Clip gain, transpose, detune, fades and envelopes cannot be copied from a Session clip."];
  if (source.looping && !close(source.startMarker, source.loopStart)) {
    notes.push("The export starts at the loop start, not at the start marker.");
  }
  if (source.warping && !sameWarpMarkers(source.warpMarkers, copy.warpMarkers)) {
    notes.push("The warp markers of this clip could not be copied, so the timing can sound different.");
  }
  if (!close(copy.startMarker, wanted.startMarker) || !close(copy.endMarker, wanted.endMarker)) {
    notes.push("Live changed the start or end marker of the copy, so the export can cover a different part.");
  }
  return notes;
}

function sessionSource(context: Context, clip: Clip): Source {
  const isLoop = clip.looping;
  const warped = clip.warping;
  return {
    kind: `Session clip, ${isLoop ? "looped" : "not looped"}, ${warped ? "warped" : "not warped"}`,
    name: clip.name,
    isLoop,
    async render(step) {
      const song = context.application.song;
      const loopSettings = sessionLoopSettings(clip);
      const beats = loopSettings.endMarker - loopSettings.startMarker;
      const track = await step("Create temporary track", () =>
        host("Live could not create the temporary audio track.", () => song.createAudioTrack()),
      );
      let undoSteps = 2;
      let rendered: Rendered | undefined;
      let failure: unknown;
      try {
        const copy = await step("Copy clip", () =>
          host("Live could not copy this clip. Move it to the Arrangement and send it from there.", () =>
            context.withinTransaction(() => {
              track.name = TEMP_TRACK_NAME;
              return track.createAudioClip({
                filePath: clip.filePath,
                startTime: 0,
                isWarped: warped,
                loopSettings,
                ...(warped && { duration: beats }),
              });
            }),
          ),
        );
        undoSteps++;
        if (warped && copy.warpMode !== clip.warpMode) {
          copy.warpMode = clip.warpMode;
          undoSteps++;
        }
        const notes = copyDifferences(clip, copy, loopSettings);
        rendered = { ...(await step("Render", () => renderRange(context, track, copy.startTime, copy.endTime))), notes };
      } catch (error) {
        failure = error;
      }
      try {
        await step.always("Delete temporary track", () => song.deleteTrack(track));
      } catch (error) {
        console.error("The temporary track could not be deleted.", error, failure);
        if (rendered) await unlink(rendered.path).catch((leftover) => console.warn("The render file stays in the temp folder.", leftover));
        throw new UserError(`Live could not delete the temporary track. Delete the track "${TEMP_TRACK_NAME}" yourself.`);
      }
      if (!rendered) throw failure;
      rendered.notes.push(`Live's Undo history now holds about ${undoSteps} extra steps from the temporary track.`);
      return rendered;
    },
  };
}
