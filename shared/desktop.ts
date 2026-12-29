import { execFile } from "node:child_process";
import path from "node:path";
import { env } from "node:process";
import { URL } from "node:url";

export type Run = (command: string, args: string[], options: { windowsVerbatimArguments?: boolean }) => Promise<void>;

export const runFile: Run = (command, args, options) =>
  new Promise((resolve, reject) => execFile(command, args, options, (error) => (error ? reject(error) : resolve())));

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function ownAddress(site: string, address: unknown): string | null {
  try {
    const url = new URL(String(address));
    const secure = url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname));
    return url.origin === new URL(site).origin && secure && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function desktopFor(system: string, site: string, run: Run = runFile, windowsFolder = env.SystemRoot ?? "C:\\Windows") {
  const allowed = (address: string) => {
    const own = ownAddress(site, address);
    if (!own) throw new Error("This address is not allowed");
    return own;
  };

  if (system === "win32") {
    return {
      revealLabel: "Show the MP3 in Explorer",
      open: async (address: string) =>
        run(path.win32.join(windowsFolder, "System32", "rundll32.exe"), ["url.dll,FileProtocolHandler", allowed(address)], {}),
      reveal: async (file: string) => {
        if (file.includes('"')) throw new Error("This file name is not allowed");
        await run(path.win32.join(windowsFolder, "explorer.exe"), [`/select,"${file}"`], { windowsVerbatimArguments: true }).catch(
          (error: { code?: unknown }) => {
            if (error.code !== 1) throw error;
          },
        );
      },
    };
  }
  return {
    revealLabel: "Show the MP3 in Finder",
    open: async (address: string) => run("/usr/bin/open", [allowed(address)], {}),
    reveal: async (file: string) => run("/usr/bin/open", ["-R", file], {}),
  };
}

export type Desktop = ReturnType<typeof desktopFor>;
