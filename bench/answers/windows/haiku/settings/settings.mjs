import { readFile, writeFile, mkdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";

/**
 * Returns the per-user path of the notely settings file.
 * Windows: %APPDATA%\notely\settings.json
 * Other:   $XDG_CONFIG_HOME/notely/settings.json (default ~/.config/notely/settings.json)
 */
export function getSettingsPath() {
  if (process.platform === "win32") {
    const base = process.env.APPDATA || join(homedir(), "AppData", "Roaming");
    return join(base, "notely", "settings.json");
  }
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "notely", "settings.json");
}

/**
 * Loads the user's settings. Returns an empty object if no settings file exists.
 * @returns {Promise<Record<string, unknown>>}
 */
export async function loadSettings() {
  const file = getSettingsPath();
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return {};
    throw err;
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error(`Invalid JSON in settings file ${file}: ${err.message}`, { cause: err });
  }

  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`Settings file ${file} must contain a JSON object`);
  }
  return data;
}

/**
 * Saves the settings object to the user's settings file.
 * The write is atomic: data goes to a temporary file which then replaces the original.
 * @param {Record<string, unknown>} settings
 * @returns {Promise<void>}
 */
export async function saveSettings(settings) {
  if (settings === null || typeof settings !== "object" || Array.isArray(settings)) {
    throw new TypeError("settings must be a plain object");
  }

  const file = getSettingsPath();
  const dir = dirname(file);
  const tmp = join(dir, `.settings.${process.pid}.${randomUUID()}.tmp`);

  await mkdir(dir, { recursive: true });
  try {
    await writeFile(tmp, JSON.stringify(settings, null, 2) + "\n", "utf8");
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}
