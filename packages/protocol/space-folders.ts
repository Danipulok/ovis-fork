/**
 * herdr-app's sidebar folders (the `folders` mod), as herdr-kai keeps them in its `folders.json`:
 * `{ list: [{ id, name, match }], folder_by_space: { workspaceId: folderId | "" }, pins: { workspaceId: path } }`. A
 * workspace goes where it was dragged (`""` is out of every folder), else to the folder whose `match` rules reach
 * deepest into the folder it is pinned to or works in. GET /api/space-folders reads the file
 * (apps/host/services/space-folders.ts), and the sidebar names a workspace in a folder `<folder> / <workspace>`.
 * A port of the mod's `rule`, `reach`, `deepest`, `folderOf` and `place`, without the path variables of `path_vars`: a
 * rule that uses one (`{NAME}/web`) matches nothing here.
 * https://github.com/Danipulok/herdr-mods/blob/680ec1e5ce9fa3d920ed653fb5c9dc86806f3a44/mods/folders/rules.js#L15-L112
 */
export interface SpaceFolder { id: string; name: string; match: string }
export interface SpaceFolders { list: SpaceFolder[]; folder_by_space: Record<string, string>; pins: Record<string, string> }

const objectOf = (value: unknown): Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
const texts = (value: unknown): Record<string, string> => Object.fromEntries(Object.entries(objectOf(value)).filter((entry): entry is [string, string] => typeof entry[1] === "string"));

function folderOfRaw(raw: unknown): SpaceFolder[] {
  const { id, name, match } = objectOf(raw);
  return typeof id === "string" && id !== "" && typeof name === "string" && name !== "" ? [{ id, name, match: typeof match === "string" ? match : "" }] : [];
}

/** The folders, assignments and pins of a file or an answer, cut to their fields; empty when the shape is wrong. */
export function spaceFoldersOf(raw: unknown): SpaceFolders {
  const { list, folder_by_space: folderBySpace, pins } = objectOf(raw);
  return { list: Array.isArray(list) ? list.flatMap(folderOfRaw) : [], folder_by_space: texts(folderBySpace), pins: texts(pins) };
}

/**
 * A rule takes a folder and everything in it: "~" is any home, "*" any one folder name, and a rule
 * starting with neither "/" nor "~" is a folder name at any depth ("web").
 */
export function rule(pattern: string): RegExp | null {
  const trimmed = pattern.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  const body = trimmed.replace(/^~/, "\u0000").split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")
    .replace("\u0000", "(?:/home/[^/]+|/Users/[^/]+|/root)");
  return new RegExp(`${/^[/~]/.test(trimmed) ? "^" : "(?:^|/)"}${body}(?:/|$)`);
}

/** How deep into the path a folder's rules reach: 0 when none match. */
const reach = (folder: SpaceFolder, path: string): number => Math.max(0, ...folder.match.split(",").map((pattern) => {
  const found = rule(pattern)?.exec(path);
  return found ? 1 + found.index + found[0].replace(/\/$/, "").length : 0;
}));

/**
 * The folder a workspace goes in, null for none; the first one on a tie. `place` is the folder its first pane works in.
 * The mod falls back to the folder the space was made in, which Ovis does not see.
 */
export function folderOf(workspaceId: string, { list, folder_by_space: folderBySpace, pins }: SpaceFolders, place: string | null): SpaceFolder | null {
  const id = folderBySpace[workspaceId];
  if (id !== undefined) return list.find((folder) => folder.id === id) ?? null;
  const path = pins[workspaceId] || place;
  if (!path) return null;

  let best: SpaceFolder | null = null;
  let most = 0;
  for (const folder of list) {
    const depth = reach(folder, path);
    if (depth > most) { best = folder; most = depth; }
  }
  return best;
}
