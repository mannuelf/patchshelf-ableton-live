import { randomBytes } from "node:crypto";
import { chmod, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { Synth } from "./site.ts";

export const RECENT_LIMIT = 5;
export const UNSENT_DAYS = 30;

export interface Connection {
  token: string;
  name: string;
}

const BUSY = new Set(["EPERM", "EACCES", "EBUSY"]);

async function replace(from: string, to: string, attempt = 1): Promise<void> {
  try {
    await rename(from, to);
  } catch (error) {
    if (attempt === 5 || !BUSY.has(String((error as { code?: unknown }).code))) throw error;
    await delay(attempt * 50);
    await replace(from, to, attempt + 1);
  }
}

const isSynth = (value: unknown): value is Synth => {
  const { name, path, thumb } = (value ?? {}) as Partial<Record<keyof Synth, unknown>>;
  return typeof name === "string" && typeof path === "string" && (thumb == null || typeof thumb === "string");
};

export function openStore(directory: string) {
  const connectionFile = path.join(directory, "connection.json");
  const recentFile = path.join(directory, "recent-synths.json");
  const read = async <T>(file: string): Promise<T | undefined> => readFile(file, "utf8").then(JSON.parse, () => undefined);
  const write = async (file: string, value: unknown) => {
    await mkdir(directory, { recursive: true });
    const temporary = `${file}.${randomBytes(4).toString("hex")}.new`;
    await writeFile(temporary, JSON.stringify(value), { mode: 0o600 });
    await chmod(temporary, 0o600);
    await replace(temporary, file).finally(() => rm(temporary, { force: true }));
  };

  return {
    async removeOldSounds() {
      const folder = path.join(directory, "exports");
      const oldest = Date.now() - UNSENT_DAYS * 24 * 60 * 60 * 1000;
      for (const name of await readdir(folder).catch(() => [])) {
        if (!name.endsWith(".mp3")) continue;
        const file = path.join(folder, name);
        await stat(file)
          .then(({ mtimeMs }) => (mtimeMs < oldest ? rm(file) : undefined))
          .catch((error) => console.warn("An old MP3 stays in the storage folder.", error));
      }
    },
    async connection(): Promise<Connection | undefined> {
      const stored = await read<Connection>(connectionFile);
      return typeof stored?.token === "string" ? stored : undefined;
    },
    connect: (connection: Connection) => write(connectionFile, connection),
    forget: () => rm(connectionFile, { force: true }),
    async recent(): Promise<Synth[]> {
      const stored = await read<unknown>(recentFile);
      return Array.isArray(stored) ? stored.filter(isSynth).slice(0, RECENT_LIMIT) : [];
    },
    async drop(path: string) {
      await write(recentFile, (await this.recent()).filter((synth) => synth.path !== path));
    },
    async used(synth: Synth) {
      const others = (await this.recent()).filter((other) => other.path !== synth.path);
      await write(recentFile, [synth, ...others].slice(0, RECENT_LIMIT));
    },
    async refresh(found: Synth[]) {
      const recent = await this.recent();
      if (recent.length) await write(recentFile, recent.map((synth) => found.find((other) => other.path === synth.path) ?? synth));
    },
  };
}

export type Store = ReturnType<typeof openStore>;
