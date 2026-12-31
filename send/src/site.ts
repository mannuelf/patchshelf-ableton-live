import { Buffer } from "node:buffer";
import { randomBytes } from "node:crypto";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { URL } from "node:url";
import { ownAddress } from "../../shared/desktop.ts";
import { readText } from "../../shared/local-page.ts";
import { Cancelled } from "../../src/export.ts";
import type { OwnPatch } from "./patches.ts";

export const SYNTH_LIMIT = 8;
const CHUNK = 64 * 1024;
const LIMITS = { idle: 15_000, total: 30_000, uploadIdle: 90_000, uploadTotal: 300_000 };
const TOKEN = /^psal_[A-Za-z0-9_-]{8,200}$/;
const OFFLINE = new Set(["ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "ENETDOWN", "EHOSTUNREACH", "EADDRNOTAVAIL"]);

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly retryAfter?: number,
  ) {
    super(code);
  }
}

export interface Synth {
  name: string;
  path: string;
  thumb: string | null;
}

export interface Code {
  device_code: string;
  user_code: string;
  expires_in: number;
  interval: number;
  verify_url: string;
}

export interface Sound {
  audio: Uint8Array;
  seconds: number;
  requestId: string;
}

export interface Upload extends Sound {
  title: string;
  synth: string;
}

export interface Saved {
  id: string;
  url: string;
  edit_url: string;
}

interface Call {
  method?: "GET" | "POST" | "DELETE";
  token?: string;
  type?: string;
  body?: Buffer;
  signal?: AbortSignal;
  timeout?: number;
  total?: number;
  onSent?: (share: number) => void;
}

interface Request extends Call {
  userAgent: string;
}

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
}

function send(url: URL, { userAgent, method = "GET", token, type, body, signal, timeout, total, onSent }: Request): Promise<Answer> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Cancelled());
    const headers: Record<string, string | number> = { "user-agent": userAgent };
    if (token) headers.authorization = `Bearer ${token}`;
    if (type) headers["content-type"] = type;
    if (method === "POST") headers["content-length"] = body?.length ?? 0;
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, { method, headers, agent: false, timeout });
    const stop = () => request.destroy(new Cancelled());
    signal?.addEventListener("abort", stop);
    const deadline = setTimeout(() => request.destroy(new ApiError("NETWORK")), total);
    const settle = () => {
      clearTimeout(deadline);
      signal?.removeEventListener("abort", stop);
    };
    const fail = (error: unknown) => {
      settle();
      const offline = OFFLINE.has(String((error as { code?: unknown }).code));
      reject(signal?.aborted ? new Cancelled() : error instanceof ApiError ? error : new ApiError(offline ? "OFFLINE" : "NETWORK"));
    };
    request.on("timeout", () => request.destroy(new ApiError("NETWORK")));
    request.on("error", fail);
    request.on("response", (response) => {
      readText(response).then((text) => {
        settle();
        resolve({ status: response.statusCode ?? 0, headers: response.headers, text });
      }, fail);
    });
    if (!body) return void request.end();
    let at = 0;
    const write = () => {
      while (at < body.length) {
        const part = body.subarray(at, at + CHUNK);
        at += part.length;
        const free = request.write(part);
        onSent?.(at / body.length);
        if (!free) return void request.once("drain", write);
      }
      request.end();
    };
    write();
  });
}

function bounded(value: unknown, least: number, most: number, otherwise: number): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.min(most, Math.max(least, Math.ceil(number))) : otherwise;
}

function read<T>({ status, headers, text }: Answer): T {
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = undefined;
  }
  const accepted = status >= 200 && status < 300;
  if (accepted && data) return data as T;
  if (accepted) throw new ApiError("BAD_ANSWER");
  const code = (data as { error?: unknown } | undefined)?.error;
  const wait = bounded(headers["retry-after"], 1, 3600, 0);
  throw new ApiError(typeof code === "string" && /^[A-Z_]{1,40}$/.test(code) ? code : `HTTP_${status}`, wait || undefined);
}

function multipart({ audio, seconds, requestId }: Sound, extra: Record<string, string>) {
  const boundary = `patchshelf-${randomBytes(16).toString("hex")}`;
  const field = (name: string, value: string) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
  const head = [
    ...Object.entries(extra).map(([name, value]) => field(name, value)),
    field("seconds", seconds.toFixed(3)),
    field("request_id", requestId),
    `--${boundary}\r\nContent-Disposition: form-data; name="audio"; filename="clip.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n`,
  ].join("");
  return {
    type: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([Buffer.from(head), audio, Buffer.from(`\r\n--${boundary}--\r\n`)]),
  };
}

export function siteClient(site: string, userAgent: string, limits = LIMITS) {
  const origin = new URL(site).origin;
  const request = (path: string, options: Call = {}) =>
    send(new URL(path, origin), { timeout: limits.idle, total: limits.total, ...options, userAgent });
  const call = async <T>(path: string, options: Call = {}) => read<T>(await request(path, options));
  const own = (address: unknown) => ownAddress(origin, address);
  const synths = async (query: string, token: string, signal?: AbortSignal) => {
    const answer = await call<{ synths?: Partial<Synth>[] }>(`/api/ableton/synths?${query}`, { token, signal });
    return (answer.synths ?? [])
      .slice(0, SYNTH_LIMIT)
      .flatMap(({ name, path, thumb }) =>
        typeof name === "string" && typeof path === "string" ? [{ name, path, thumb: own(thumb) }] : [],
      );
  };

  const post = (path: string, token: string, form: ReturnType<typeof multipart>, signal: AbortSignal, onSent: (share: number) => void) =>
    call<Partial<Saved>>(path, {
      method: "POST",
      token,
      ...form,
      signal,
      onSent,
      timeout: limits.uploadIdle,
      total: limits.uploadTotal,
    });

  return {
    origin,
    own,
    async connect(signal?: AbortSignal): Promise<Code> {
      const answer = await call<Partial<Code>>("/api/ableton/connect", {
        method: "POST",
        type: "application/json",
        body: Buffer.from(JSON.stringify({ add_sound: true })),
        signal,
      });
      const { device_code, user_code, verify_url } = answer;
      if (typeof device_code !== "string" || typeof user_code !== "string") throw new ApiError("BAD_ANSWER");
      return {
        device_code,
        user_code,
        verify_url: String(verify_url),
        expires_in: bounded(answer.expires_in, 60, 1800, 600),
        interval: bounded(answer.interval, 1, 30, 3),
      };
    },
    async token(device_code: string, signal?: AbortSignal) {
      const { token, name } = await call<{ token?: unknown; name?: unknown }>("/api/ableton/connect/token", {
        method: "POST",
        type: "application/json",
        body: Buffer.from(JSON.stringify({ device_code })),
        signal,
      });
      if (typeof token !== "string" || !TOKEN.test(token) || typeof name !== "string") throw new ApiError("BAD_ANSWER");
      return { token, name };
    },
    me: (token: string, signal?: AbortSignal) => call<{ name: string }>("/api/ableton/me", { token, signal }),
    async disconnect(token: string) {
      const answer = await request("/api/ableton/me", { method: "DELETE", token });
      if (answer.status !== 204 && answer.status !== 401) read(answer);
    },
    search: (words: string, token: string, signal?: AbortSignal) => synths(`q=${encodeURIComponent(words.slice(0, 80))}`, token, signal),
    lookUp: (paths: string[], token: string, signal?: AbortSignal) =>
      synths(`paths=${paths.map(encodeURIComponent).join(",")}`, token, signal),
    async patches(synth: string, token: string, signal?: AbortSignal): Promise<OwnPatch[]> {
      const answer = await call<{ patches?: unknown }>(`/api/ableton/patches?synth=${encodeURIComponent(synth)}`, { token, signal });
      if (!Array.isArray(answer.patches)) throw new ApiError("BAD_ANSWER");
      return answer.patches.flatMap((entry) => {
        const { id, title, visibility, clip_seconds } = (entry ?? {}) as Record<string, unknown>;
        if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id) || typeof title !== "string") return [];
        return [{ id, title, visibility: String(visibility), seconds: typeof clip_seconds === "number" ? clip_seconds : null }];
      });
    },
    async upload(token: string, upload: Upload, signal: AbortSignal, onSent: (share: number) => void): Promise<Saved> {
      const form = multipart(upload, { title: upload.title, synth: upload.synth });
      const saved = await post("/api/ableton/patches", token, form, signal, onSent);
      if (typeof saved.id !== "string") throw new ApiError("BAD_ANSWER");
      return saved as Saved;
    },
    async addSound(token: string, id: string, sound: Sound, replaces: number | null, signal: AbortSignal, onSent: (share: number) => void) {
      const form = multipart(sound, replaces === null ? {} : { replace: "true", expected_seconds: String(replaces) });
      const saved = await post(`/api/ableton/patches/${encodeURIComponent(id)}/clip`, token, form, signal, onSent);
      if (typeof saved.id !== "string") throw new ApiError("BAD_ANSWER");
      return saved as Pick<Saved, "id" | "url">;
    },
  };
}

export type Site = ReturnType<typeof siteClient>;
