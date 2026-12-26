import { describe, expect, it } from "bun:test";
import { folderOf, rule, spaceFoldersOf, type SpaceFolders } from "./space-folders.ts";

const folders: SpaceFolders = {
  list: [
    { id: "code", name: "code", match: "~/Code/*" },
    { id: "client", name: "client", match: "~/Code/Client/app/*, ~/Notes" },
    { id: "web", name: "web", match: "web" },
  ],
  folder_by_space: { dragged: "code", out: "", gone: "deleted-folder" },
  pins: { pinned: "/home/someone/Code/Client/app/x", dragged: "/srv/web", blank: "" },
};
const idOf = (workspaceId: string, from: SpaceFolders, place: string | null) => folderOf(workspaceId, from, place)?.id ?? null;

describe("herdr-app's sidebar folders", () => {
  it.each([
    ["~/Code/*", "/home/someone/Code/app", true],
    ["~/Code/*", "/Users/someone/Code/app/src", true],
    ["~/Code/*", "/home/someone/Code", false],
    ["~/Code/*", "/srv/home/someone/Code/app", false],
    ["~/Code/*", "/root/Code/app", true],
    ["~/my.app", "/home/someone/my.app", true],
    ["~/my.app", "/home/someone/my-app", false],
    ["web", "/srv/sites/web/app", true],
    ["web", "/srv/sites/webapp", false],
    ["web", "/srv/sites/myweb", false],
    ["/srv/", "/srv", true],
  ])("rule %p matches %p: %p", (pattern, path, matches) => {
    expect(rule(pattern)?.test(path)).toBe(matches);
  });

  it("an empty rule matches nothing", () => {
    expect(rule("  ")).toBeNull();
  });

  it("places a workspace where it was dragged, else in the folder whose rule reaches deepest", () => {
    expect(idOf("dragged", folders, "/home/someone/Code/Client/app/x")).toBe("code");
    expect(idOf("out", folders, "/home/someone/Code/app")).toBeNull();
    expect(idOf("gone", folders, "/home/someone/Code/app")).toBeNull();
    expect(idOf("new", folders, "/home/someone/Code/Client/app/x")).toBe("client");
    expect(idOf("new", folders, "/home/someone/Code/other")).toBe("code");
    expect(idOf("new", folders, "/home/someone/Notes")).toBe("client");
    expect(idOf("new", folders, "/srv/web")).toBe("web");
    expect(idOf("new", folders, "/home/someone/Code/app/web")).toBe("web");
    expect(idOf("new", folders, "/srv/other")).toBeNull();
    expect(idOf("new", folders, null)).toBeNull();
  });

  it("reads a pinned workspace's folder from its pin, not from where its pane works, and an empty pin as none", () => {
    expect(idOf("pinned", folders, "/srv/web")).toBe("client");
    expect(idOf("pinned", folders, null)).toBe("client");
    expect(idOf("dragged", folders, null)).toBe("code");
    expect(idOf("blank", folders, "/srv/web")).toBe("web");
  });

  it("the first folder wins a tie", () => {
    const tied: SpaceFolders = { list: [{ id: "a", name: "a", match: "~/Code/*" }, { id: "b", name: "b", match: "~/Code/*" }], folder_by_space: {}, pins: {} };
    expect(idOf("new", tied, "/home/someone/Code/app")).toBe("a");
  });

  it("cuts a file to its fields and drops what has the wrong shape", () => {
    expect(spaceFoldersOf({ list: [{ id: "a", name: "A", folded: true, match: "x", color: "ansi4", path: "~/x" }, { id: "b", name: "B", folded: "yes" }, { id: "c", name: "" }, { name: "no id" }, 7], folder_by_space: { sp1: "a", sp2: 3 }, pins: { sp1: "/srv", sp2: null }, colors: { sp1: "ansi3" }, version: 4 }))
      .toEqual({ list: [{ id: "a", name: "A", match: "x" }, { id: "b", name: "B", match: "" }], folder_by_space: { sp1: "a" }, pins: { sp1: "/srv" } });

    expect(spaceFoldersOf(null)).toEqual({ list: [], folder_by_space: {}, pins: {} });
    expect(spaceFoldersOf([])).toEqual({ list: [], folder_by_space: {}, pins: {} });
  });
});
