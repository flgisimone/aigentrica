// Private files of ~/.aigentrica shared by the panel file (F122), the registry of projects (F140-03) and the single panel
// with its session files (F140-04): a folder that is a real directory of this user closed to others, files 0600 written
// atomically, locks taken exclusively, whether a pid is alive and whether a port answers.
// Contract of the files: aigentrica-state docs/f140-pannello-per-progetto.md §2.2.
import { connect } from "node:net";

// F150-06: the launcher is copied alone into ~/.aigentrica/launcher, so these primitives live in its folder.
export { pidAlive, safeDir, takeLock, writePrivate } from "./launcher/files.ts";

/** Something listens on the port of 127.0.0.1: with the pid alive, the panel (SEC-122-05). */
export const portAnswers = (port: number, ms = 500) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(ms, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
