import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

const APP_NAME = "notely";
const FILE_NAME = "settings.json";

function settingsDir() {
  if (process.env.NOTELY_CONFIG_DIR) {
    return process.env.NOTELY_CONFIG_DIR;
  }

  switch (process.platform) {
    case "darwin":
      return path.join(os.homedir(), "Library", "Application Support", APP_NAME);
    case "win32":
      return path.join(process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"), APP_NAME);
    default: {
      const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
      return path.join(base, APP_NAME);
    }
  }
}

export function settingsPath() {
  return path.join(settingsDir(), FILE_NAME);
}

export async function loadSettings() {
  const file = settingsPath();
  let raw;
  try {
    raw = await fs.readFile(file, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") {
      return {};
    }
    throw err;
  }

  try {
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new TypeError("settings must be a JSON object");
    }
    return parsed;
  } catch (err) {
    throw new Error(`Invalid settings file at ${file}: ${err.message}`, { cause: err });
  }
}

export async function saveSettings(settings) {
  if (settings === null || typeof settings !== "object" || Array.isArray(settings)) {
    throw new TypeError("settings must be a plain object");
  }

  const dir = settingsDir();
  const file = path.join(dir, FILE_NAME);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;

  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  await fs.writeFile(tmp, JSON.stringify(settings, null, 2) + "\n", {
    encoding: "utf8",
    mode: 0o600,
  });
  await fs.rename(tmp, file);
}
