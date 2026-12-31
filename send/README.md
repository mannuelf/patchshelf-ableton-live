# PATCH SHELF for Ableton Live

Right-click a clip and click **PATCH SHELF > Send clip…**. The extension makes an MP3 of the sound and creates a new, private patch on your PATCH SHELF profile with that sound. Then it shows a QR code. Scan it with your phone to copy the knob positions beside the synth. You can also add the sound to a patch that you already have.

The menu entry is on audio clips (Session and Arrangement) and on a time selection on one audio track in the Arrangement.

Version 1.2.0. PATCH SHELF for Ableton Live is not made or endorsed by Ableton. Ableton and Live are trademarks of Ableton AG.

## Requirements

- macOS or Windows. Windows is built for, but not tried on a Windows computer.
- A Live version that supports Extensions: Live 12 Suite Beta 12.4.5 or later, or the Live 13 beta. There is no date for a normal release.
- A PATCH SHELF account and an internet connection.

## Packages

| File | Name in Live | Site |
| --- | --- | --- |
| `PATCH-SHELF-1.2.0.ablx` | PATCH SHELF | https://patchshelf.com |
| `PATCH-SHELF-LOCAL-TEST-1.2.0.ablx` | PATCH SHELF LOCAL TEST | http://localhost:3086 |

The two packages have separate storage folders, so each one has its own connection.

The LOCAL TEST package is only for development. Its windows show **Local test**. It needs the local site to run on port 3086 on the same computer. Its QR codes point to `localhost`, so a phone cannot open them. If you installed it to try it, remove it.

## Install

1. Download `PATCH-SHELF-1.2.0.ablx` from https://patchshelf.com/ableton.
2. In Live, open Settings, then Extensions. Turn off Developer Mode.
3. Drop the `.ablx` file on the Extensions page.

An update has the same name and author as the version before it, so Live gives it the same identity and the same storage folder. Your connection and recent synths stay.

The log of an installed extension is:

- macOS: `~/Library/Preferences/Ableton/Live <version>/ExtensionHost.txt`
- Windows: `%APPDATA%\Ableton\Live <version>\Preferences\ExtensionHost.txt`

To remove the extension, first click **Disconnect** in its window. Then remove it on the same Extensions page. **Disconnect** makes the key on your computer useless. If you cannot do that, remove the connection on your account page on the site.

Live does not delete the storage folder of a removed extension. The folder keeps the key (if you did not disconnect) and the MP3 files that were not sent. Delete it yourself:

- macOS: `~/Library/Application Support/Ableton/Extensions Data/patch-shelf.patch-shelf`
- Windows: `patch-shelf.patch-shelf` in the `Extensions Data` folder of your Ableton folder, usually `%APPDATA%\Ableton\Extensions Data\patch-shelf.patch-shelf`

## Use

The first time:

1. Right-click a clip and click **Send clip…**. The window shows a code.
2. Click **Open patchshelf.com/connect**, or scan the QR code with your phone.
3. Sign in there, type the code and approve it. The window in Live continues by itself.

Each time:

1. Check the name of the new patch.
2. Choose the synth. The last synth that you used is already chosen.
3. Click **Next**.
4. Click **+ New patch**, or choose one of your patches of that synth and click **Add sound**. When you have no patch of that synth, this step does not show.
5. Live shows its progress window. You can cancel there.
6. For a new patch, save the knobs before you touch the synth.

## Add the sound to a patch that you have

The list shows your patches of the synth: first those without a sound, then the newest first. When the name of the clip matches the title of a patch (one or two typing errors are allowed), that patch is first. Nothing is chosen for you. When there are more than 8 patches, a field filters the list.

When the patch has a sound, the window asks before it replaces the sound. The old sound is deleted. When the patch is public, everybody can hear the new sound. Only the sound changes: the settings, the title, the notes and the visibility stay.

A connection from version 1.1.2 or earlier can only make new patches. The window then offers **Connect again**. **+ New patch** works without it.

Live is blocked while a window of the extension is open. Each window has a **Cancel** or **Close** button, and the Escape key closes it.

## If the sound is not sent

The window says why in one sentence: this computer has no internet connection, PATCH SHELF does not answer, PATCH SHELF answered with an error, or PATCH SHELF no longer accepts this computer. It has **Try again**. It sends the same MP3 again. It does not make a second patch, also when the first answer got lost or when you cancelled the upload.

If you cancel the upload late, PATCH SHELF can already have the whole file and make the patch. **Try again** does not make a second one. If you close the window, look for the patch on the site.

If you close that window, the MP3 stays in the `exports` folder of the storage folder. The window shows the path and can show the file in Finder or Explorer. The extension cannot send that file later. Add it to a patch on the site, or send the clip again from Live.

After a successful upload, the extension deletes the MP3. It deletes an MP3 that was not sent when it is more than 30 days old, the next time you use **Send clip…**.

If PATCH SHELF does not answer when the first window opens, you can still choose a recent synth and try to send. A search keeps the words that you typed, and it runs again by itself when PATCH SHELF answers.

## Undo steps

Live can render only the Arrangement. For a Session clip the extension adds a temporary audio track, puts a copy of the clip on it, renders it and deletes the track. Your own tracks and clips do not change.

This leaves about 3 or 4 steps in the Undo history. One Undo brings the temporary track back. Continue to press Undo until the track is gone again.

These new steps also remove your Redo history. Actions that you had undone before you sent a Session clip cannot be done again.

The extension adds no audio file to your project folder. If Live cannot use the file of a Session clip for the temporary track, a window tells you. Move the clip to the Arrangement and send it from there. Live can write its analysis file (`.asd`) next to an audio file.

If Live cannot delete the track, a window tells you. Delete the track "PATCH SHELF temporary (delete me)".

## Limits

- Windows is not tried on a real computer.
- A proxy server is not supported.
- The sound is the sound before the effects of the track.
- A Session clip is copied without clip gain, transpose, detune, fades and envelopes.
- A sound must be 10 to 120 seconds long. A shorter loop repeats until it is long enough. A longer sound is cut at 120 seconds. Of a longer clip or selection, only the start is rendered. If the tempo changes inside it, the result can be shorter than 120 seconds.
- The new patch is private and its settings are not filled in.
- The limits of your plan apply: number of patches, private patches, audio clips and storage.
- The extension adds a sound to synth patches only, not to rack patches.

## What the extension keeps on your computer

The storage folder is in your own user account:

- macOS: `~/Library/Application Support/Ableton/Extensions Data/patch-shelf.patch-shelf`
- Windows: in the `Ableton` folder of your user profile. The log shows the full path.

It contains:

- `connection.json`: the key of this computer and the name of your account. On macOS only your user can read it (mode 0600). Windows ignores this mode. There the file has the same protection as the other files in your user profile, so other users without administrator rights cannot read it.
- `recent-synths.json`: the last 5 synths that you used.
- `exports`: MP3 files that were not sent, for 30 days at most.

The extension shows its windows from a small server that listens only on this computer, on a random address, while a window is open. The key is never sent to a window.

The extension connects only to https://patchshelf.com. With each request it sends its version and the operating system, for example `PATCH-SHELF-Live/1.2.0 (win32)`. The window loads the small synth pictures from the same site.

## Development

In the root of the repository run `npm install`. Then, in `send/`:

```
npm test               # tests with a fake site
npm run typecheck
npm run package        # PATCH-SHELF-1.2.0.ablx
npm run package:local  # PATCH-SHELF-LOCAL-TEST-1.2.0.ablx
npm run source         # PATCH-SHELF-1.2.0-source.zip
```

`npm run source` stops if the archive would contain a file of Ableton's SDK, a secret or a path of this computer. [BUILD.txt](BUILD.txt) says how to build from the archive.

The site offers both files at `/ableton/`. Publish the source archive of the same build together with the package.

## Licences

The MP3 encoder is [`@breezystack/lamejs`](https://github.com/shijinyu/lamejs) 1.2.7, a port of LAME. Its licence is **LGPL-3.0**. It is not modified.

What we do for this licence:

- The library is its own file in the package, `dist/lamejs.mjs`, not minified. It is not part of our bundle, and the extension loads it when it starts.
- You can replace it. A `.ablx` file is a ZIP file: replace `dist/lamejs.mjs`, make the ZIP file again and drop it on the Extensions page.
- The package has a notice and the texts of the LGPL and GPL.
- We publish our source and build files at https://patchshelf.com/ableton/PATCH-SHELF-1.2.0-source.zip. Ableton's SDK is not in it.
- We do not forbid anyone to change the library or to study the extension to find faults in such a change.

The QR codes are made with [`uqr`](https://github.com/unjs/uqr) 0.1.2 (MIT).

Each package includes `THIRD_PARTY_NOTICES.txt` and the licence texts.
