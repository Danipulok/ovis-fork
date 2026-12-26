import { afterEach, beforeEach, describe, expect, it, jest, spyOn } from "bun:test";
import { act, createElement } from "react";
import type { SpaceFolders } from "../../../../packages/protocol/space-folders.ts";
import { openPage, type Page } from "./page.fixture.ts";
import { SPACE_FOLDERS_REFRESH_MS, useSpaceFolders } from "./useSpaceFolders.ts";

const named = (name: string): SpaceFolders => ({ list: [{ id: "f", name, match: "" }], folder_by_space: {}, pins: {} });

describe("useSpaceFolders", () => {
  let page: Page;
  let fetch: ReturnType<typeof spyOn>;
  let answer: () => Promise<Response>;
  let seen: SpaceFolders;

  function Probe({ machineId, wanted }: { machineId: string; wanted: boolean }) {
    seen = useSpaceFolders(machineId, wanted);
    return null;
  }
  const settle = () => act(async () => { for (let turn = 0; turn < 10; turn += 1) await Promise.resolve(); });
  const draw = async (machineId = "local", wanted = true) => { await page.render(createElement(Probe, { machineId, wanted })); await settle(); };
  const pass = async (ms: number) => { await act(async () => { jest.advanceTimersByTime(ms); }); await settle(); };
  const show = (state: "visible" | "hidden") => Object.defineProperty(page.window.document, "visibilityState", { configurable: true, value: state });
  const turnTo = async (state: "visible" | "hidden") => {
    show(state);
    await act(async () => { page.window.document.dispatchEvent(new page.window.Event("visibilitychange")); });
    await settle();
  };
  const names = () => seen.list.map((folder) => folder.name);

  beforeEach(() => {
    page = openPage();
    show("visible");
    jest.useFakeTimers();
    answer = async () => Response.json(named("one"));
    fetch = spyOn(globalThis, "fetch").mockImplementation(Object.assign(() => answer(), { preconnect: globalThis.fetch.preconnect }));
  });
  afterEach(async () => {
    await page.close();
    jest.useRealTimers();
    fetch.mockRestore();
  });

  it("reads the folders at once and again every 3 s, and keeps the same object for the same answer", async () => {
    await draw();
    expect([names(), fetch.mock.calls.length]).toEqual([["one"], 1]);

    const before = seen;
    await pass(SPACE_FOLDERS_REFRESH_MS);
    expect([fetch.mock.calls.length, seen === before]).toEqual([2, true]);

    answer = async () => Response.json(named("two"));
    await pass(SPACE_FOLDERS_REFRESH_MS);
    expect(names()).toEqual(["two"]);
  });

  it("asks nothing while the page is hidden, and at once when it is shown again", async () => {
    await draw();
    await turnTo("hidden");
    await pass(SPACE_FOLDERS_REFRESH_MS * 3);
    expect(fetch.mock.calls.length).toBe(1);

    answer = async () => Response.json(named("two"));
    await turnTo("visible");
    expect([names(), fetch.mock.calls.length]).toEqual([["two"], 2]);
  });

  it("keeps the folders it has when a read fails", async () => {
    await draw();
    answer = async () => { throw new TypeError("offline"); };
    await pass(SPACE_FOLDERS_REFRESH_MS);
    expect([names(), fetch.mock.calls.length]).toEqual([["one"], 2]);
  });

  it("has none for another PC's roster, and asks for none", async () => {
    await draw("laptop");
    await pass(SPACE_FOLDERS_REFRESH_MS);
    expect([names(), fetch.mock.calls.length]).toEqual([[], 0]);
  });

  it("drops the folders when they are turned off, an answer still on its way and the reads after it included", async () => {
    await draw();
    let finish!: (response: Response) => void;
    answer = () => new Promise((resolve) => { finish = resolve; });
    await pass(SPACE_FOLDERS_REFRESH_MS);
    await draw("local", false);
    finish(Response.json(named("late")));
    await settle();
    await pass(SPACE_FOLDERS_REFRESH_MS);
    expect([names(), fetch.mock.calls.length]).toEqual([[], 2]);
  });
});
