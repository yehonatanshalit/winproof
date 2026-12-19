import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { randomUUID } from "node:crypto";

function settingsPath() {
  const home = homedir();
  let base;

  if (process.platform === "win32") {
    base = process.env.APPDATA;
    if (!base || !isAbsolute(base)) {
      base = join(home, "AppData", "Roaming");
    }
  } else if (process.platform === "darwin") {
    base = join(home, "Library", "Application Support");
  } else {
    base = process.env.XDG_CONFIG_HOME;
    if (!base || !isAbsolute(base)) {
      base = join(home, ".config");
    }
  }

  return join(base, "notely", "settings.json");
}

function validate(settings) {
  if (settings === null || typeof settings !== "object" || Array.isArray(settings)) {
    throw new TypeError("Notely settings must be a JSON object.");
  }
}

/** Returns an empty object if no settings file exists. Other errors propagate. */
export async function loadSettings() {
  let contents;

  try {
    contents = await readFile(settingsPath(), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }

  const settings = JSON.parse(contents);
  validate(settings);
  return settings;
}

/**
 * Replaces the settings file atomically.
 * Concurrent saves use last-writer-wins semantics.
 */
export async function saveSettings(settings) {
  validate(settings);
  const contents = JSON.stringify(settings, null, 2);
  validate(JSON.parse(contents));

  const destination = settingsPath();
  const directory = dirname(destination);

  await mkdir(directory, { recursive: true, mode: 0o700 });

  const temporary = join(directory, `.settings-${randomUUID()}.tmp`);
  let created = false;

  try {
    await writeFile(temporary, `${contents}\n`, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    created = true;
    await rename(temporary, destination);
  } finally {
    if (created) {
      await rm(temporary, { force: true });
    }
  }
}
