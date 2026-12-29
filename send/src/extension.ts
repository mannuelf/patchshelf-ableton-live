import { platform } from "node:process";
import type { ActivationContext } from "@ableton-extensions/sdk";
import { desktopFor } from "../../shared/desktop.ts";
import { startApp } from "./app.ts";
import logo from "../assets/logo.png";
import main from "./pages/main.html";
import outcome from "./pages/outcome.html";
import style from "./pages/style.css";

export function activate(activation: ActivationContext): void {
  startApp(activation, {
    site: SITE,
    commandPrefix: LOCAL_TEST ? "patchshelf.local" : "patchshelf",
    pages: { main, outcome, style, logo },
    desktop: desktopFor(platform, SITE),
    system: platform,
    version: VERSION,
    localTest: LOCAL_TEST,
  });
}
