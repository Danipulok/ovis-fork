import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { act, createElement } from "react";
import { openPage, type Page } from "../lib/page.fixture.ts";

import type { SessionSnapshot, WorkspaceInfo } from "../../../../packages/protocol/protocol.ts";
import type { AppActions } from "../lib/actions.ts";
import { AppLayoutContext, appLayoutOf, ReorderContext } from "../lib/machineContext.tsx";
import { HERDR_APP_FOLDERS_STORAGE_KEY, SettingsProvider } from "../lib/settings.ts";
import { inactiveSidebarFilter } from "../lib/sidebarFilter.ts";
import { SidebarFilterProvider } from "../lib/sidebarFilterContext.ts";
import { currentSidebarPins, setSidebarPins } from "../lib/sidebarPins.ts";
import { SETTINGS_STORAGE_KEY } from "../lib/themeBoot.ts";
import { ReorderCoordinator } from "../lib/workspaceOrder.ts";
import type { SpaceFolders } from "../../../../packages/protocol/space-folders.ts";
import { Sidebar } from "./Sidebar.tsx";

const TUI = appLayoutOf({ version: "0.9.5", protocol: 22 });

const workspace = (id: string): WorkspaceInfo =>
  ({ workspace_id: id, label: id, active_tab_id: `${id}:t`, number: 1, tab_count: 1, pane_count: 1, focused: false, agent_status: "idle", worktree: null });
const roster = (workspaces: WorkspaceInfo[], cwd: Record<string, string> = {}): SessionSnapshot => ({
  protocol: 22, version: "test", workspaces, layouts: [], agents: [],
  tabs: workspaces.map((entry) => ({ tab_id: entry.active_tab_id, workspace_id: entry.workspace_id, label: entry.label, number: 1, pane_count: 1, focused: false, agent_status: "idle" })),
  panes: workspaces.map((entry) => ({ pane_id: `${entry.workspace_id}:p`, workspace_id: entry.workspace_id, tab_id: entry.active_tab_id, terminal_id: `${entry.workspace_id}:term`, revision: 1, focused: false,
    agent: "claude", agent_status: "idle", ...(cwd[entry.workspace_id] ? { cwd: cwd[entry.workspace_id] } : {}) })),
});
const actions = new Proxy({}, { get: () => () => {} }) as AppActions;
const FOLDERS: SpaceFolders = {
  list: [{ id: "f1", name: "client", match: "" }, { id: "f2", name: "code", match: "~/Code/*" }, { id: "f3", name: "empty", match: "" }],
  folder_by_space: { a: "f1", hidden: "f1", out: "" },
  pins: { pinned: "/home/someone/Code/other" },
};
const answer = (routes: (url: string) => Response | null) => Object.assign(async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input);
  return routes(url) ?? Response.json({ error: "not_found" }, { status: 404 });
}, { preconnect: globalThis.fetch.preconnect });

describe("herdr-app's folders in the sidebar's names", () => {
  let page: Page;
  const storageBefore = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let pinsBefore: string[];
  let fetch: ReturnType<typeof spyOn>;

  beforeEach(() => {
    page = openPage();
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: page.window.localStorage });
    fetch = spyOn(globalThis, "fetch").mockImplementation(answer((url) => url.endsWith("/api/space-folders") ? Response.json(FOLDERS) : null));
    pinsBefore = currentSidebarPins();
    setSidebarPins([]);
  });

  afterEach(async () => {
    fetch.mockRestore();
    setSidebarPins(pinsBefore);
    await page.close();
    if (storageBefore) Object.defineProperty(globalThis, "localStorage", storageBefore);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });

  async function draw(snapshot: SessionSnapshot, selected: string, online = true): Promise<void> {
    await page.render(createElement(SettingsProvider, null, createElement(SidebarFilterProvider, { value: { filter: inactiveSidebarFilter(), reportBranches: () => {} } },
      createElement(AppLayoutContext.Provider, { value: TUI }, createElement(ReorderContext.Provider, { value: new ReorderCoordinator() },
        createElement(Sidebar, { snapshot, online, selectedPaneId: selected, actions }))))));
    await act(async () => {});
  }
  const texts = (selector: string): string[] => [...page.container.querySelectorAll(selector)].map((node) => node.textContent ?? "");
  const shownRows = () => [...page.container.querySelectorAll("li[data-workspace]")].map((row) => row.getAttribute("data-workspace"));
  /** each row's name as it reads, the folder in front of it included */
  const names = () => [...page.container.querySelectorAll(".workspace-name")].map((node) => {
    const before = node.previousElementSibling;
    return before?.classList.contains("workspace-in-folder") ? `${before.textContent} ${node.textContent}` : node.textContent;
  });
  const askedFolders = () => fetch.mock.calls.some((call: unknown[]) => String(call[0]).endsWith("/api/space-folders"));

  it("names a workspace in a folder after it, `<folder> / <workspace>`, in herdr's order", async () => {
    await draw(roster([workspace("loose"), workspace("b"), workspace("a"), workspace("out")], { b: "/home/someone/Code/app", out: "/home/someone/Code/other" }), "loose:p");
    expect([shownRows(), names()]).toEqual([["loose", "b", "a", "out"], ["loose", "code / b", "client / a", "out"]]);
  });

  it("puts the folder on the line that names the workspace, on two-line rows", async () => {
    page.window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ sidebarRows: "two" }));
    const snapshot = roster([workspace("a"), workspace("hidden"), workspace("b")], { a: "/srv/a" });
    const titled = { a: { title: "a" }, hidden: { label: "fix login" }, b: { label: "write docs" } } as const;
    await draw({ ...snapshot, panes: snapshot.panes.map((pane) => ({ ...pane, ...titled[pane.workspace_id as keyof typeof titled] })) }, "a:p");
    expect([names(), texts(".workspace-place")]).toEqual([["client / a", "client / hidden", "b"], ["fix login", "write docs"]]);
  });

  it("drops a branch that only repeats the name from the end of a compact row in a folder", async () => {
    const checkout = { checkout_path: "/srv/login-page", is_linked_worktree: false, repo_key: "repo", repo_name: "login-page", repo_root: "/srv/login-page" };
    const listing = { source: { repo_key: "repo", repo_name: "login-page", repo_root: "/srv/login-page", source_checkout_path: "/srv/login-page", source_workspace_id: "login-page" },
      worktrees: [{ path: "/srv/login-page", branch: "feat/login-page", label: "login-page", is_linked_worktree: false, is_bare: false, is_detached: false, is_prunable: false, open_workspace_id: "login-page" }] };

    fetch.mockImplementation(answer((url) => url.endsWith("/api/space-folders") ? Response.json({ ...FOLDERS, folder_by_space: { "login-page": "f1" } })
      : url.includes("/api/worktree/inventory") ? Response.json({ entries: [{ workspace_id: "login-page", listing }] }) : null));
    await draw(roster([{ ...workspace("login-page"), worktree: checkout }]), "login-page:p");
    const deadline = Date.now() + 5_000;
    while (!fetch.mock.calls.some((call: unknown[]) => String(call[0]).includes("/api/worktree/inventory"))) {
      if (Date.now() > deadline) throw new Error("the sidebar never read the branches");
      await Bun.sleep(10);
    }

    await act(async () => {});
    expect([names(), texts(".workspace-branch-tail")]).toEqual([["client / login-page"], []]);
  });

  it("takes the folder from the pin, else from the first pane that says where it works", async () => {
    const snapshot = roster([workspace("pinned"), workspace("b")], { pinned: "/srv/x", b: "/home/someone/Code/app" });
    const later = { ...snapshot.panes[1]!, pane_id: "b:q", terminal_id: "b:term2", cwd: "/srv/x" };
    await draw({ ...snapshot, panes: [...snapshot.panes, later] }, "b:p");
    expect(names()).toEqual(["code / pinned", "code / b"]);
  });

  it("follows the pane to another folder", async () => {
    await draw(roster([workspace("b")], { b: "/srv/x" }), "b:p");
    const before = names();
    await draw(roster([workspace("b")], { b: "/home/someone/Code/app" }), "b:p");
    expect([before, names()]).toEqual([["b"], ["code / b"]]);
  });

  it("names the folder once for a workspace and the linked worktrees under it", async () => {
    const tree = (path: string, linked: boolean) => ({ checkout_path: path, is_linked_worktree: linked, repo_key: "repo", repo_name: "app", repo_root: "/home/someone/Code/app" });
    await draw(roster([{ ...workspace("app"), worktree: tree("/home/someone/Code/app", false) }, { ...workspace("fix"), worktree: tree("/home/someone/Code/app-fix", true) }],
      { app: "/home/someone/Code/app", fix: "/home/someone/Code/app-fix" }), "app:p");
    expect([shownRows(), names()]).toEqual([["app", "fix"], ["code / app", "fix"]]);
  });

  it("keeps the folder in the name while this PC is disconnected", async () => {
    const snapshot = roster([workspace("a")]);
    await draw(snapshot, "a:p");
    await draw(snapshot, "a:p", false);
    expect(names()).toEqual(["client / a"]);
  });

  it("says the folder in the row's tooltip", async () => {
    await draw(roster([workspace("a"), workspace("out")]), "a:p");
    const titles = [...page.container.querySelectorAll("li[data-workspace] [data-pane][title]")].map((node) => node.getAttribute("title")?.split(" — ")[1]);
    expect(titles).toEqual(["client / a", "out"]);
  });

  it("names no folder without a folders file", async () => {
    fetch.mockImplementation(answer(() => null));
    await draw(roster([workspace("a"), workspace("loose")]), "loose:p");
    expect(names()).toEqual(["a", "loose"]);
  });

  it("with herdr-app folders off, reads no folders and draws the workspace's own name", async () => {
    page.window.localStorage.setItem(HERDR_APP_FOLDERS_STORAGE_KEY, "false");
    await draw(roster([workspace("a"), workspace("b")], { b: "/home/someone/Code/app" }), "a:p");
    expect([names(), askedFolders()]).toEqual([["a", "b"], false]);
  });
});
