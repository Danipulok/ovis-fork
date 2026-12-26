import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "../index.ts";
import * as spaceFolders from "./space-folders.ts";

const { handleSpaceFoldersRequest, spaceFoldersPath } = spaceFolders;

const roots: string[] = [];
const fileIn = (content: unknown): string => {
  const dir = mkdtempSync(join(tmpdir(), "space-folders-"));
  roots.push(dir);
  const path = join(dir, "folders.json");
  if (content !== undefined) writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
  return path;
};
afterEach(() => { for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const stored = {
  list: [{ id: "a", name: "A", folded: false, path: "~/A/", match: "~/A/*", color: "ansi4" }, { id: "b", name: "B", folded: true, match: "" }],
  folder_by_space: { sp1: "a" },
  archive: [{ id: "old", archived_at: 100 }],
  pins: { sp2: "/srv/a" },
  version: 4,
};
const get = (path: string | null) => handleSpaceFoldersRequest(new Request("http://x/api/space-folders"), path);

describe("/api/space-folders", () => {
  it("answers the file's folders, assignments and pins", async () => {
    const response = get(fileIn(stored));
    expect([response.status, response.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(await response.json()).toEqual({ list: [{ id: "a", name: "A", match: "~/A/*" }, { id: "b", name: "B", match: "" }], folder_by_space: { sp1: "a" }, pins: { sp2: "/srv/a" } });
  });

  it("reads the file herdr-kai keeps", () => {
    expect(spaceFoldersPath("/home/someone")).toBe(join("/home/someone", ".config", "herdr-kai", "folders.json"));
  });

  it("reads no assignments under `of`, the key herdr-kai has replaced", async () => {
    const { folder_by_space: of, ...rest } = stored;
    expect((await get(fileIn({ ...rest, of })).json()).folder_by_space).toEqual({});
  });

  it("answers no folders for a missing file, one that does not parse, and a server whose panes are elsewhere", async () => {
    for (const path of [fileIn(undefined), fileIn("{not json"), null]) expect(await get(path).json()).toEqual({ list: [], folder_by_space: {}, pins: {} });
  });

  it("takes GET only", () => {
    expect(handleSpaceFoldersRequest(new Request("http://x/api/space-folders", { method: "POST" }), null).status).toBe(405);
  });

  it.each([[true, spaceFoldersPath()], [false, null]])("with `localFiles` %p a server reads %p", async (localFiles, path) => {
    const state = mkdtempSync(join(tmpdir(), "space-folders-server-"));
    roots.push(state);
    const handler = spyOn(spaceFolders, "handleSpaceFoldersRequest").mockImplementation(() => Response.json({}));
    const server = createServer({ port: 0, stateDir: state, token: "test-space-folders", localFiles });
    try {
      await fetch(`http://localhost:${server.port}/api/space-folders`, { headers: { authorization: "Bearer test-space-folders" } });
      expect(handler.mock.calls.map((call) => call[1])).toEqual([path]);
    } finally { handler.mockRestore(); await server.stop(); }
  });
});
