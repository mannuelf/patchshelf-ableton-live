import assert from "node:assert/strict";
import { mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { desktopFor } from "../../shared/desktop.ts";
import { siteClient } from "../src/site.ts";
import { openStore } from "../src/store.ts";
import { mainWindow, type Windows } from "../src/windows.ts";
import { fakeWindows } from "./fake-page.ts";
import { fakeSite } from "./fake-site.ts";

test("a closed window stops its open requests and stores no late key", async (t) => {
  const site = await fakeSite();
  const directory = mkdtempSync(path.join(tmpdir(), "windows-"));
  t.after(() => {
    site.close();
    rmSync(directory, { recursive: true, force: true });
  });
  site.connect = "approved";
  let pending: Promise<unknown> | undefined;
  const windows = fakeWindows([
    async ({ ask }) => {
      await ask("code");
      site.hangToken = true;
      pending = ask("poll").catch(() => "cut off");
      await new Promise((resolve) => setTimeout(resolve, 100));
      return "cancel";
    },
  ]);
  const context: Windows = {
    pages: { main: "const data = __DATA__;", outcome: "", style: "", logo: "" },
    site: siteClient(site.origin, "test"),
    store: openStore(directory),
    desktop: desktopFor("darwin", site.origin),
    version: "0",
    localAddress: "",
    show: (url) => windows.dialog(url),
  };

  assert.equal(await mainWindow(context, { mode: "send", title: "x", clipName: "" }), undefined);
  assert.equal(await pending, "cut off");
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(site.openSockets(), 0);
  assert.deepEqual(windows.failures, []);
  assert.equal(existsSync(path.join(directory, "connection.json")), false);
});
