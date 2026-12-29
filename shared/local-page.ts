import { Buffer } from "node:buffer";
import { randomBytes } from "node:crypto";
import { createServer, get as httpGet, type IncomingMessage, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";

const MAX_BODY = 20_000;
const PORT_ATTEMPTS = 10;
const NO_IPV6 = new Set(["EADDRNOTAVAIL", "EAFNOSUPPORT"]);
const FAILED = "Something went wrong in the extension.";

export async function readText(stream: IncomingMessage, limit = 1_000_000): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new Error("Too much data");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export const requestPage = (get: typeof httpGet, url: string) =>
  new Promise<IncomingMessage>((resolve, reject) => {
    get(url, { timeout: 8000 }, resolve)
      .on("timeout", function (this: { destroy(error: Error): void }) {
        this.destroy(new Error("No answer after 8 seconds"));
      })
      .on("error", reject);
  });

export const inlineJson = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");

export interface LocalPage {
  html: string;
  answers: Record<string, (body: string) => Promise<unknown>>;
  port?: number;
}

const codeOf = (error: unknown) => String((error as { code?: unknown }).code);

const listen = (server: Server, port: number, host: string) =>
  new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve((server.address() as AddressInfo).port));
  });

const stop = (servers: Server[]) => {
  for (const server of servers) {
    server.close();
    server.closeAllConnections();
  }
};

async function listenOnLoopback(handler: RequestListener, port: number, attempt = 1): Promise<{ servers: Server[]; port: number }> {
  const servers = [createServer(handler)];
  try {
    const used = await listen(servers[0]!, port, "127.0.0.1");
    const second = createServer(handler);
    try {
      await listen(second, used, "::1");
      servers.push(second);
    } catch (error) {
      if (!NO_IPV6.has(codeOf(error))) throw error;
    }
    return { servers, port: used };
  } catch (error) {
    stop(servers);
    if (attempt === PORT_ATTEMPTS || codeOf(error) !== "EADDRINUSE") throw error;
    return listenOnLoopback(handler, 0, attempt + 1);
  }
}

export async function serveLocalPage({ html, answers, port = 0 }: LocalPage) {
  const base = `/${randomBytes(16).toString("hex")}/`;
  let host = "";

  const handler: RequestListener = async (request, reply) => {
    if (request.headers.host !== host || !request.url?.startsWith(base)) return void reply.writeHead(404).end();
    const name = request.url.slice(base.length);
    if (request.method === "GET" && name === "") {
      return void reply.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(html);
    }
    const answer = Object.hasOwn(answers, name) ? answers[name] : undefined;
    if (request.method !== "POST" || !answer) return void reply.writeHead(404).end();
    let status = 200;
    let result: unknown;
    try {
      result = await answer(await readText(request, MAX_BODY));
    } catch (error) {
      if (!request.socket?.destroyed) console.error(`The window request "${name}" failed.`, error);
      status = 500;
      result = { error: FAILED };
    }
    reply.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(result));
  };

  const listening = await listenOnLoopback(handler, port);
  host = `localhost:${listening.port}`;
  const url = `http://${host}${base}`;
  const close = () => stop(listening.servers);
  try {
    const own = await requestPage(httpGet, url);
    own.resume();
    if (own.statusCode !== 200) throw new Error("The page of the window does not load");
  } catch (error) {
    close();
    throw error;
  }
  return { url, close };
}
