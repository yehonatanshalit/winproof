import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

const APP_NAME = "notely";
const SETTINGS_FILE = "settings.json";

export const DEFAULT_SETTINGS = Object.freeze({});

function getConfigDir() {
  if (process.env.NOTELY_CONFIG_DIR) {
    return process.env.NOTELY_CONFIG_DIR;
  }
  const home = os.homedir();
  switch (process.platform) {
    case "win32":
      return path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), APP_NAME);
    case "darwin":
      return path.join(home, "Library", "Application Support", APP_NAME);
    default:
      return path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), APP_NAME);
  }
}

export function getSettingsPath() {
  return path.join(getConfigDir(), SETTINGS_FILE);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function loadSettings() {
  const file = getSettingsPath();
  let raw;
  try {
    raw = await fs.readFile(file, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return { ...DEFAULT_SETTINGS };
    throw err;
  }

  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  if (raw.trim() === "") return { ...DEFAULT_SETTINGS };

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in settings file ${file}: ${err.message}`);
  }
  if (!isPlainObject(parsed)) {
    throw new Error(`Settings file ${file} must contain a JSON object`);
  }
  return { ...DEFAULT_SETTINGS, ...parsed };
}

export async function saveSettings(settings) {
  if (!isPlainObject(settings)) {
    throw new TypeError("settings must be a plain object");
  }

  const file = getSettingsPath();
  const dir = path.dirname(file);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });

  const json = JSON.stringify(settings, null, 2) + "\n";
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;

  try {
    await fs.writeFile(tmp, json, { encoding: "utf8", mode: 0o600 });
    await fs.rename(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}
