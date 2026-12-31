# PATCH SHELF for Ableton Live

Right-click a clip and click **PATCH SHELF > Send clip…**. The extension makes an MP3 of the sound and creates a new, private patch with that sound on your [PATCH SHELF](https://patchshelf.com) profile. Then it shows a QR code. Scan it with your phone and copy the knob positions beside the synth. You can also add the sound to a patch that you already have.

<img src="docs/patch-open.png" alt="Ableton Live with the Saved window and its QR code, and beside it the new patch open on PATCH SHELF.">

PATCH SHELF for Ableton Live is not made or endorsed by Ableton. Ableton and Live are trademarks of Ableton AG.

## Install

Get the extension and the steps at **https://patchshelf.com/ableton**.

You need:

- A Live version that supports Extensions: Live 12 Suite Beta 12.4.5 or later, or the Live 13 beta. There is no date for a normal release.
- macOS or Windows. **Windows is not tested yet.**
- A PATCH SHELF account and an internet connection.

In Live, open Settings, then Extensions. Turn off Developer Mode. Drop the `.ablx` file on the Extensions page.

## How it looks

**1. Connect once.** Type the code from Live on patchshelf.com/connect and approve it.

<img src="docs/connect-code.png" alt="Live shows a code, and the same code is typed on patchshelf.com/connect.">

<img src="docs/approve.png" width="320" alt="The page asks to connect Ableton Live to an account, with Approve and Cancel.">

**2. Choose the synth and send.**

<img src="docs/choose-synth.png" alt="A search for a synth in the window, with pictures of the synths that it found.">

**3. Scan the code and copy the knobs.**

<img src="docs/saved.png" alt="The Saved window with a QR code and the text: Now save the knobs, before you touch the synth.">

## What it reads, stores and sends

| Data | Where it comes from | Where it goes | When |
| --- | --- | --- | --- |
| Name of the clip (of the track, for a time selection) | Live | The title field and the MP3 file name | When you click **Send clip…** |
| Loop, warp, markers, mute and audio file path of the clip | Live | Memory only | When you send |
| The rendered sound, before track effects | Live's temporary folder | Memory, then the file is deleted | When you send |
| MP3 (192 kbit/s) | The extension | Your storage folder, then patchshelf.com. Deleted from your computer after a successful send; else after 30 days at the next use | When you send |
| Title, synth, length, request id | The window | patchshelf.com | When you send |
| Title, visibility and sound length of your patches of the chosen synth | patchshelf.com | Memory only, shown in the window | After you choose the synth |
| Connection key and account name | patchshelf.com | `connection.json` in your storage folder. The key goes only to patchshelf.com | When you connect, and with each request |
| Last 5 synths | patchshelf.com | `recent-synths.json` in your storage folder | When you send |
| Words that you type in the synth search | The window | patchshelf.com, in the request address | While you type |
| Extension version and operating system | The extension | patchshelf.com, as `User-Agent` | With each request |

Your IP address reaches the site, as with any web request. See https://patchshelf.com/privacy. The window loads small synth pictures from patchshelf.com. Live's log gets the steps and their times, not the name or path of your MP3 after a successful send.

It connects only to https://patchshelf.com. It does nothing until you click **Send clip…**. While a window is open, a small server listens on your own computer only. It does not change your tracks or clips and adds no audio file to your project.

The storage folder stays when you remove the extension. Click **Disconnect** first. [send/README.md](send/README.md) says where the folder is and describes each step.

## Build it

You need Node.js 24.14.1 or later and your own copy of Ableton's Extensions SDK 1.0.0-beta.2. The SDK is not in this repository, because Ableton's licence does not let us pass it on.

1. Copy `ableton-extensions-sdk-1.0.0-beta.2.tgz` and `ableton-extensions-cli-1.0.0-beta.2.tgz` into `sdk/`.
2. In the top folder, run `npm install`.
3. In `send/`, run `npm run package`.

[send/BUILD.txt](send/BUILD.txt) has the details, also how to use your own build of the MP3 library.

### Tests without the SDK

```
npm pkg delete "dependencies.@ableton-extensions/sdk" "devDependencies.@ableton-extensions/cli"
npm ci
npm test
cd send && npm test
```

Do not commit that change of `package.json`. The tests that need the SDK are not in this repository. The MP3 tests need macOS.

## Limits

- A sound must be 10 to 120 seconds long. A shorter loop repeats. A longer sound is cut at 120 seconds.
- The sound is the sound before the effects of the track.
- A Session clip is copied without clip gain, transpose, detune, fades and envelopes. It leaves a few Undo steps and removes your Redo history.
- A new patch is private. You can also add or replace the sound of a synth patch of your own; if it is public, everybody can hear the sound. The limits of your plan apply.
- A proxy server is not supported.

## Windows is not tested

If you have Windows, try these steps and [send us a report](../../issues/new?template=windows-test.md):

1. Drop the `.ablx` on Live's Extensions page. **Send clip…** appears on a clip and on a time selection.
2. The first window shows the logo, the code and the QR code, with readable text in light and dark.
3. **Open patchshelf.com/connect** opens the default browser.
4. Approve the code. The window goes on by itself, and the connection survives a restart of Live.
5. Send a Session clip and an Arrangement clip named `CON`, then one with accents and emoji.
6. **Open in the browser** on the Saved window opens the edit page of the patch.
7. Turn the network off, read the sentence, turn it on and see the window recover.
8. After a failed upload, **Show the MP3 in Explorer** selects the file, also with a space in the user name.
9. Escape, Cancel and Close close every window. The scroll bars look right at 125% and 150% scaling.
10. Look in `%APPDATA%\Ableton\Live <version>\Preferences\ExtensionHost.txt` for permission or TLS errors, also with antivirus HTTPS scanning on.

## Licence

Our code is MIT. The MP3 library is LGPL-3.0, the QR library is MIT, and the PATCH SHELF name and logo are not free to use. See [LICENSE](LICENSE).
