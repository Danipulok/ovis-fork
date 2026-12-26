import { useEffect, useState } from "react";
import { LOCAL_MACHINE } from "../../../../packages/protocol/machines.ts";
import { spaceFoldersOf, type SpaceFolders } from "../../../../packages/protocol/space-folders.ts";
import { fetchSpaceFolders } from "./api.ts";

/** how often the folders are read again while the page is shown: herdr-app changes them with no event to us */
export const SPACE_FOLDERS_REFRESH_MS = 3_000;
const NONE: SpaceFolders = spaceFoldersOf(null);

/**
 * herdr-app's sidebar folders (packages/protocol/space-folders.ts) for this PC's roster, read when `wanted` turns on,
 * when the page is shown again and every 3 s; another PC's roster has none, since the file is on this disk.
 */
export function useSpaceFolders(machineId: string, wanted: boolean): SpaceFolders {
  const [folders, setFolders] = useState<SpaceFolders>(NONE);
  const shown = machineId === LOCAL_MACHINE && wanted;

  useEffect(() => {
    if (!shown) { setFolders(NONE); return; }
    const controller = new AbortController();
    const { signal } = controller;
    const read = (): void => {
      if (document.visibilityState !== "visible") return;
      fetchSpaceFolders(signal).then(
        // an answer that says the same keeps the old object, so the sidebar is not drawn again
        (next) => { if (!signal.aborted) setFolders((now) => JSON.stringify(now) === JSON.stringify(next) ? now : next); },
        () => { /* the next read tries again */ },
      );
    };
    read();
    const timer = setInterval(read, SPACE_FOLDERS_REFRESH_MS);
    document.addEventListener("visibilitychange", read);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [shown]);

  return folders;
}
