import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { isAbsolute, join } from "node:path";
import { randomUUID } from "node:crypto";

function settingsDirectory() {
  if (platform() === "darwin") {
    return join(homedir(), "Library", "Application Support", "notely");
  }

  // XDG paths must be absolute; ignore unset or relative values.
  const xdgHome = process.env.XDG_CONFIG_HOME;
  const configHome = xdgHome && isAbsolute(xdgHome) ? xdgHome : join(homedir(), ".config");

  return join(configHome, "notely");
}

function validateSettings(settings) {
  if (settings === null || typeof settings !== "object" || Array.isArray(settings)) {
    throw new TypeError("Notely settings must be a JSON object.");
  }
}

// Missing settings are treated as an empty object.
// Invalid JSON and filesystem errors other than ENOENT are propagated.
export async function loadSettings() {
  const file = join(settingsDirectory(), "settings.json");

  let contents;
  try {
    contents = await readFile(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }

  const settings = JSON.parse(contents);
  validateSettings(settings);
  return settings;
}

// Atomically replaces the file; concurrent saves use last-writer-wins.
// Settings must be JSON-serializable.
export async function saveSettings(settings) {
  validateSettings(settings);

  const json = JSON.stringify(settings, null, 2);
  if (json === undefined) {
    throw new TypeError("Notely settings must be JSON-serializable.");
  }
  validateSettings(JSON.parse(json));

  const directory = settingsDirectory();
  await mkdir(directory, { recursive: true, mode: 0o700 });

  const file = join(directory, "settings.json");
  const temporaryFile = join(directory, `.settings-${randomUUID()}.tmp`);

  try {
    await writeFile(temporaryFile, `${json}\n`, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
    await rename(temporaryFile, file);
  } catch (error) {
    // Do not remove an existing file if exclusive creation failed.
    if (error.code !== "EEXIST") {
      await rm(temporaryFile, { force: true }).catch(() => {});
    }
    throw error;
  }
}
