import chokidar, { type FSWatcher } from "chokidar";
import type { SkillRegistry } from "./registry.js";
import { log } from "../utils/logger.js";

/**
 * Debounced re-scan on filesystem changes.
 *
 * Editors write files in bursts (write temp file, rename, chmod), so a naive
 * watcher would rescan five times per keystroke-save. A 300ms quiet window
 * collapses the burst into one scan.
 */
export function watchRegistry(registry: SkillRegistry, debounceMs = 300): FSWatcher {
  const watcher = chokidar.watch(registry.rootPaths, {
    ignoreInitial: true,
    depth: 4,
    ignored: /(^|[\\/])(node_modules|\.git|dist)([\\/]|$)/,
    awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 },
  });

  let timer: NodeJS.Timeout | undefined;
  const schedule = (event: string, file: string) => {
    log.debug(`watch: ${event}`, file);
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      registry
        .scan()
        .then((result) => log.info("registry rescanned after change", result))
        .catch((error) => log.warn("registry rescan failed", error));
    }, debounceMs);
  };

  watcher.on("add", (file) => schedule("add", file));
  watcher.on("change", (file) => schedule("change", file));
  watcher.on("unlink", (file) => schedule("unlink", file));
  watcher.on("error", (error) => log.warn("watcher error", error));

  log.info("watching skill roots for changes", registry.rootPaths);
  return watcher;
}
