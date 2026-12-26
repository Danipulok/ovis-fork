/**
 * GET /api/space-folders: herdr-app's sidebar folders (packages/protocol/space-folders.ts), read from the file its
 * `folders` mod keeps. A server whose panes are on another machine has no such file (`path` null): no folders.
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spaceFoldersOf } from "../../../packages/protocol/space-folders.ts";
import { jsonResponse } from "../platform/http.ts";

export const spaceFoldersPath = (home = homedir()): string => join(home, ".config", "herdr-kai", "folders.json");

/** The file as JSON; null when there is none or it does not parse. */
function readFile(path: string): unknown {
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; }
}

export function handleSpaceFoldersRequest(request: Request, path: string | null): Response {
  const reply = (body: unknown, status = 200) => jsonResponse(body, status, { "cache-control": "no-store" });
  if (request.method !== "GET") return reply({ error: { code: "method_not_allowed", message: "Use GET /api/space-folders" } }, 405);

  return reply(spaceFoldersOf(path === null ? null : readFile(path)));
}
