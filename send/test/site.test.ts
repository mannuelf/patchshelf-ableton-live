import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { test, type TestContext } from "node:test";
import { ApiError, siteClient } from "../src/site.ts";

const LIMITS = { idle: 2000, total: 300, uploadIdle: 2000, uploadTotal: 300 };

async function site(t: TestContext, handler: RequestListener, limits = LIMITS) {
  const server = createServer(handler);
  const sockets = new Set<Socket>();
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const client = siteClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, "test", limits);
  return { client, open: () => sockets.size };
}

const json =
  (status: number, value: unknown, headers = {}): RequestListener =>
  (_, reply) =>
    void reply.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(value));

const trickle: RequestListener = (_, reply) => {
  reply.writeHead(200, { "content-type": "application/json" });
  const timer = setInterval(() => reply.write(" "), 20);
  reply.on("close", () => clearInterval(timer));
};

const code = (expected: string) => (error: unknown) => error instanceof ApiError && error.code === expected;

test("an answer that keeps trickling ends at the total deadline", async (t) => {
  const context = await site(t, trickle);
  const started = Date.now();
  await assert.rejects(context.client.connect(), code("NETWORK"));
  assert.ok(Date.now() - started < 1500);
});

test("an abort closes the open connection to the site", async (t) => {
  const context = await site(t, trickle, { ...LIMITS, total: 60_000 });
  const closing = new AbortController();
  const pending = context.client.connect(closing.signal);
  setTimeout(() => closing.abort(), 100);
  await assert.rejects(pending);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(context.open(), 0);
});

for (const [given, wanted] of [
  [{ interval: 0, expires_in: 1e15 }, { interval: 3, expires_in: 1800 }],
  [{ interval: 1e9, expires_in: 1 }, { interval: 30, expires_in: 60 }],
  [{ interval: "x", expires_in: -5 }, { interval: 3, expires_in: 600 }],
] as const) {
  test(`interval ${given.interval} and expires_in ${given.expires_in} are bounded`, async (t) => {
    const context = await site(t, json(200, { device_code: "psad_1", user_code: "ABCD-EFGH", verify_url: "x", ...given }));
    const { interval, expires_in } = await context.client.connect();
    assert.deepEqual({ interval, expires_in }, wanted);
  });
}

test("a very large Retry-After is at most one hour", async (t) => {
  const context = await site(t, json(429, { error: "RATE_LIMITED" }, { "retry-after": "99999999999" }));
  await assert.rejects(context.client.connect(), (error: unknown) => (error as ApiError).retryAfter === 3600);
});

for (const answer of [{ token: 123, name: "n" }, { token: null }, { name: "only" }, { token: "other_secret_1", name: "n" }, { token: "psal_secret_1" }]) {
  test(`the token answer ${JSON.stringify(answer)} is refused`, async (t) => {
    const context = await site(t, json(200, answer));
    await assert.rejects(context.client.token("psad_1"), code("BAD_ANSWER"));
  });
}
