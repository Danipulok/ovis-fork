import { useEffect, useState, useSyncExternalStore } from "react";
import type { Workspace } from "../../../packages/wire/v1.ts";
import { folderOf, type SpaceFolders, spaceFoldersOf } from "../../../packages/wire/space-folders.ts";
import { within } from "./outbox.ts";
import type { PcView } from "./pc.ts";
import { panesOf } from "./pcs.ts";
import { remember } from "./remember.ts";
import { notifySettings, saved, subscribeSettings } from "./settings.ts";
import { fetch, isOwn } from "./way.ts";

/** Kept for this device alone. It is in no list of counted.ts, as upstream's counts do not know it. */
const SHOWN = "ovis:herdr-app-folders";
export const showsFolders = (): boolean => saved(SHOWN) !== false;
export function showFolders(shown: boolean): void { remember(SHOWN, JSON.stringify(shown)); notifySettings(); }

/** herdr-app changes its folders with no event to us. */
const EVERY_MS = 3_000, ANSWER_MS = 10_000;
const NONE = spaceFoldersOf(null);

/** The herdr-app folders of the PC this page came from, read while somebody looks: the file is on that PC's disk. */
function useFolders(): SpaceFolders {
  const shown = useSyncExternalStore(subscribeSettings, showsFolders), [folders, setFolders] = useState(NONE);
  useEffect(() => {
    if (!shown) return;
    let over = false, asks = false;
    const ask = async (): Promise<void> => {
      if (document.hidden || asks) return;
      asks = true;
      try {
        const answer = await fetch("/api/space-folders", { signal: within(ANSWER_MS) });
        // a PC whose Ovis does not know them has none; any other failure leaves what was there
        if (!answer.ok && answer.status !== 404) return;
        const next = answer.ok ? spaceFoldersOf(await answer.json()) : NONE;
        // the same answer keeps the old object, so the list is not drawn again
        if (!over) setFolders((now) => JSON.stringify(now) === JSON.stringify(next) ? now : next);
      } catch { /* the next one tries again */ } finally { asks = false; }
    };
    const again = (): void => void ask();
    again();
    const timer = setInterval(again, EVERY_MS);
    document.addEventListener("visibilitychange", again);
    return () => { over = true; clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [shown]);
  return shown ? folders : NONE;
}

/** The name of the folder that a workspace is in: by where its first pane works, else by where it was opened. */
export const folderIn = (folders: SpaceFolders, pc: PcView, workspace: Workspace): string | null =>
  isOwn(pc.address) ? folderOf(workspace.id, folders, panesOf(pc, workspace).find(({ folder }) => folder)?.folder ?? workspace.folder ?? null)?.name ?? null : null;

export function useSpaceFolders(): (pc: PcView, workspace: Workspace) => string | null {
  const folders = useFolders();
  return (pc, workspace) => folderIn(folders, pc, workspace);
}
