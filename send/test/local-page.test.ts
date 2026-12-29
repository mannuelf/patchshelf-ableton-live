import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { test, type TestContext } from "node:test";
import { serveLocalPage } from "../../shared/local-page.ts";

const get = (url: URL, address: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    request({ host: address, port: url.port, path: url.pathname, headers: { host: url.host } }, (reply) => {
      let body = "";
      reply.setEncoding("utf8").on("data", (part) => (body += part));
      reply.on("end", () => resolve({ status: reply.statusCode!, body }));
    })
      .on("error", reject)
      .end();
  });

async function served(t: TestContext, port?: number) {
  const page = await serveLocalPage({ html: "ours", answers: {}, port });
  t.after(page.close);
  return new URL(page.url);
}

test("the window server answers on 127.0.0.1 and on ::1 under the name localhost", async (t) => {
  const url = await served(t);
  assert.equal(url.hostname, "localhost");
  for (const address of ["127.0.0.1", "::1"]) assert.deepEqual(await get(url, address), { status: 200, body: "ours" });
});

for (const taken of ["127.0.0.1", "::1"]) {
  test(`a port that another program holds on ${taken} is not used`, async (t) => {
    const other = createServer((_, reply) => void reply.end("theirs"));
    await new Promise<void>((resolve) => other.listen(0, taken, resolve));
    t.after(() => void other.close());
    const { port } = other.address() as { port: number };
    const url = await served(t, port);
    assert.notEqual(Number(url.port), port);
    for (const address of ["127.0.0.1", "::1"]) assert.equal((await get(url, address)).body, "ours");
  });
}

test("a failed answer gives the window a fixed sentence and puts the details in the log", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const failure = new Error("EACCES /Users/someone/secret");
  const page = await serveLocalPage({ html: "", answers: { boom: () => Promise.reject(failure) } });
  t.after(page.close);
  const reply = await fetch(`${page.url}boom`, { method: "POST" });
  assert.equal(reply.status, 500);
  assert.deepEqual(await reply.json(), { error: "Something went wrong in the extension." });
  assert.equal(log.mock.calls[0]!.arguments[1], failure);
});

test("a body that is too large does not stop the window server", async (t) => {
  t.mock.method(console, "error", () => {});
  const page = await serveLocalPage({ html: "ours", answers: { take: async () => ({}) } });
  t.after(page.close);
  for (const size of [25_000, 2_000_000]) {
    await fetch(`${page.url}take`, { method: "POST", body: "x".repeat(size) }).catch(() => {});
  }
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal((await fetch(page.url)).status, 200);
});
