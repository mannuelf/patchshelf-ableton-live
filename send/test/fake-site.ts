import { Buffer } from "node:buffer";
import { createServer, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";

export type PatchReply = "lost" | "hang" | { status: number; error: string; retryAfter?: number };

export interface Received {
  fields: Record<string, string>;
  audio: Buffer;
  authorization: string;
}

async function body(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function parts(raw: Buffer, type: string) {
  const boundary = `--${type.split("boundary=")[1]}`;
  const fields: Record<string, string> = {};
  let audio: Buffer = Buffer.alloc(0);
  for (let at = raw.indexOf(boundary); ; ) {
    const next = raw.indexOf(boundary, at + boundary.length);
    if (next < 0) break;
    const part = raw.subarray(at + boundary.length + 2, next - 2);
    const split = part.indexOf("\r\n\r\n");
    const name = /name="([^"]+)"/.exec(part.subarray(0, split).toString())![1]!;
    if (name === "audio") audio = part.subarray(split + 4);
    else fields[name] = part.subarray(split + 4).toString("utf8");
    at = next;
  }
  return { fields, audio };
}

export async function fakeSite() {
  const site = {
    origin: "",
    publicOrigin: "",
    down: false,
    hangToken: false,
    openSockets: () => 0,
    connect: "pending" as "pending" | "approved" | "denied" | "expired",
    tokens: new Set<string>(),
    issued: 0,
    codes: 0,
    removed: [] as string[],
    patches: new Map<string, string>(),
    uploads: [] as Received[],
    own: [] as { id: string; title: string; visibility: string; clip_seconds: number | null }[],
    oldTokens: new Set<string>(),
    sounds: [] as (Received & { id: string })[],
    asked: undefined as unknown,
    beforeSound: () => {},
    replies: [] as PatchReply[],
    requests: [] as { method: string; url: string; headers: IncomingHttpHeaders }[],
    hanging: () => {},
    close: () => {},
  };

  const synths = () => [
    { name: "Behringer Crave", path: "/new/behringer/crave", thumb: `${site.publicOrigin}/thumbs/crave.webp` },
    { name: "Moog One", path: "/new/moog/one", thumb: "https://pictures.example/one.webp" },
  ];

  const json = (reply: ServerResponse, status: number, value: unknown, headers = {}) =>
    void reply.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(value));

  const server = createServer(async (request, reply) => {
    const { pathname, searchParams } = new URL(request.url!, site.origin);
    const route = `${request.method} ${pathname}`;
    site.requests.push({ method: request.method!, url: request.url!, headers: request.headers });
    if (request.headers.origin) return json(reply, 403, { error: "FORBIDDEN" });
    const raw = await body(request);
    if (site.down) return json(reply, 503, {});
    if (route === "POST /api/ableton/connect") {
      site.asked = JSON.parse(raw.toString() || "{}");
      site.codes++;
      return json(reply, 200, {
        device_code: `psad_${site.codes}`,
        user_code: "ABCD-EFGH",
        expires_in: 600,
        interval: 1,
        verify_url: `${site.publicOrigin}/connect`,
      });
    }
    if (route === "POST /api/ableton/connect/token") {
      if (site.hangToken) return;
      if (site.connect !== "approved") return json(reply, 400, { error: site.connect.toUpperCase() });
      const token = `psal_secret_${++site.issued}`;
      site.tokens.add(token);
      return json(reply, 200, { token, name: "Test Musician" });
    }
    const authorization = request.headers.authorization ?? "";
    const token = authorization.replace("Bearer ", "");
    if (!site.tokens.has(token)) return json(reply, 401, { error: "NOT_CONNECTED" });
    if (route === "GET /api/ableton/me") return json(reply, 200, { name: "Test Musician" });
    if (route === "DELETE /api/ableton/me") {
      site.tokens.delete(token);
      site.removed.push(token);
      return void reply.writeHead(204).end();
    }
    if (route === "GET /api/ableton/synths") {
      const paths = searchParams.get("paths");
      const words = searchParams.get("q")?.toLowerCase() ?? "";
      return json(reply, 200, {
        synths: synths().filter((synth) => (paths ? paths.split(",").includes(synth.path) : synth.name.toLowerCase().includes(words))),
      });
    }
    const sound = /^POST \/api\/ableton\/patches\/([\w-]+)\/clip$/.exec(route)?.[1];
    if ((sound || route === "GET /api/ableton/patches") && site.oldTokens.has(token)) {
      return json(reply, 403, { error: "RECONNECT_NEEDED" });
    }
    if (route === "GET /api/ableton/patches") return json(reply, 200, { patches: site.own });
    if (sound) {
      site.beforeSound();
      site.sounds.push({ ...parts(raw, request.headers["content-type"]!), authorization, id: sound });
      const next = site.replies.shift();
      if (typeof next === "object") return json(reply, next.status, { error: next.error });
      if (next === "lost") return void request.socket.destroy();
      return json(reply, 200, { id: sound, title: "x", url: `${site.publicOrigin}/patches/behringer/crave/${sound}#sounds` });
    }
    if (route === "POST /api/ableton/patches") {
      const upload = { ...parts(raw, request.headers["content-type"]!), authorization };
      site.uploads.push(upload);
      const next = site.replies.shift();
      if (next === "hang") return site.hanging();
      if (typeof next === "object") {
        return json(reply, next.status, { error: next.error }, next.retryAfter ? { "retry-after": String(next.retryAfter) } : {});
      }
      const requestId = upload.fields.request_id!;
      const id = site.patches.get(requestId) ?? `patch${site.patches.size + 1}`;
      site.patches.set(requestId, id);
      if (next === "lost") return void request.socket.destroy();
      return json(reply, 201, {
        id,
        url: `${site.publicOrigin}/patches/behringer/crave/${id}`,
        edit_url: `${site.publicOrigin}/patches/${id}/edit`,
      });
    }
    json(reply, 404, { error: "NOT_FOUND" });
  });

  const sockets = new Set<Socket>();
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  site.openSockets = () => sockets.size;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  site.origin = site.publicOrigin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  site.close = () => {
    server.close();
    server.closeAllConnections();
  };
  return site;
}

export type FakeSite = Awaited<ReturnType<typeof fakeSite>>;
