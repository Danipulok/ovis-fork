import { expect, test } from "bun:test";
import { fc } from "../../../packages/protocol/property.test-helpers.ts";
import { spaceFoldersOf } from "../../../packages/wire/space-folders.ts";
import { type Entity, keyOf, type Pane, type Workspace } from "../../../packages/wire/v1.ts";
import type { PcView } from "./pc.ts";

// it belongs to a browser: what it reads of one while it loads
Object.assign(globalThis, { matchMedia: globalThis.matchMedia ?? (() => ({ matches: false })), localStorage: globalThis.localStorage ?? { getItem: () => null, setItem: () => {}, removeItem: () => {} }, location: globalThis.location ?? new URL("http://localhost/next/"), innerWidth: 1280 });
Object.defineProperty(navigator, "language", { value: "en", configurable: true });
const { folderIn } = await import("./space-folders.ts");

const FOLDERS = spaceFoldersOf({ list: [{ id: "a", name: "Shop", match: "/shop" }, { id: "b", name: "Tools", match: "/tools" }], folder_by_space: {}, pins: {} });
const NAMES: Record<string, string> = { "/shop": "Shop", "/tools": "Tools" };

function pcOf(address: string, panes: readonly string[], opened: string | undefined): { pc: PcView; workspace: Workspace } {
  const ids = panes.map((_, at) => `p${at}`);
  const workspace = { kind: "workspace", id: "w", name: "api", panes: ids, tabs: ids.map((id) => `${id}t`), front: ids[0], ...opened !== undefined && { folder: opened } } as Workspace;
  const entities: Entity[] = [workspace, ...panes.flatMap((folder, at): Entity[] => [{ kind: "pane", id: `p${at}`, title: "", folder, status: "unknown", agent: null } as Pane, { kind: "tab", id: `p${at}t`, name: null, shape: { pane: `p${at}` }, alone: null }])];
  return { workspace, pc: { id: address || null, address, name: "box", connection: "live", brief: false, seen: 1, watch: false, entities: new Map(entities.map((one) => [keyOf(one), one])) } };
}

const place = fc.constantFrom("/shop", "/tools", "/elsewhere", "");

test("a workspace is in the folder its first pane with a place works in, else in the one it was opened in", () => {
  fc.assert(fc.property(fc.array(place, { maxLength: 4 }), fc.option(place, { nil: undefined }), (panes, opened) => {
    const { pc, workspace } = pcOf("", panes, opened);
    expect(folderIn(FOLDERS, pc, workspace)).toBe(NAMES[panes.find(Boolean) ?? opened ?? ""] ?? null);
  }));
});

test("a workspace of another PC is in none, as the folders are of the PC the page came from", () => {
  fc.assert(fc.property(fc.array(place, { maxLength: 4 }), fc.option(place, { nil: undefined }), (panes, opened) => {
    const { pc, workspace } = pcOf("mini", panes, opened);
    expect(folderIn(FOLDERS, pc, workspace)).toBeNull();
  }));
});
