import assert from "node:assert/strict";

export interface Page {
  url: string;
  data: Record<string, any>;
  html: string;
  ask(name: string, body?: object): Promise<any>;
}

export type Visit = (page: Page) => Promise<string>;

export function fakeWindows(visits: Visit[]) {
  const answers: string[] = [];
  const failures: unknown[] = [];
  return {
    answers,
    failures,
    async dialog(url: string) {
      try {
        const html = await (await fetch(url)).text();
        const ask = async (name: string, body: object = {}) => {
          const text = await (await fetch(url + name, { method: "POST", body: JSON.stringify(body) })).text();
          answers.push(text);
          return JSON.parse(text);
        };
        const visit = visits.shift();
        assert.ok(visit, "one window more than expected");
        return await visit({ url, html, data: JSON.parse(/^const data = (.*);$/m.exec(html)![1]!), ask });
      } catch (error) {
        failures.push(error);
        return "close";
      }
    },
  };
}

export const send =
  (synth = "/new/behringer/crave", title?: string): Visit =>
  async ({ data, ask }) => {
    assert.equal((await ask("state")).step, "form");
    await ask("synths", { words: synth.split("/").at(-1) });
    await ask("send", { title: title ?? data.title, synth });
    return "send";
  };

export const addTo =
  (patch: string, replace = false, synth = "/new/behringer/crave"): Visit =>
  async ({ data, ask }) => {
    await ask("state");
    await ask("synths", { words: synth.split("/").at(-1) });
    await ask("patches", { synth });
    await ask("send", { title: data.title, synth, patch, replace });
    return "send";
  };

export const approve =
  (site: { connect: string }): Visit =>
  async ({ data, ask }) => {
    assert.equal(data.mode, "connect");
    await ask("code");
    site.connect = "approved";
    assert.equal((await ask("poll")).state, "connected");
    return "connected";
  };
