import { readFileSync } from "node:fs";
import noDevNull from "./rules/no-dev-null.js";
import noFileUrlMainGuard from "./rules/no-file-url-main-guard.js";
import noProcessEnvHome from "./rules/no-process-env-home.js";
import noSpawnShimWithoutShell from "./rules/no-spawn-shim-without-shell.js";
import noUrlPathnameAsPath from "./rules/no-url-pathname-as-path.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

const rules = {
  "no-file-url-main-guard": noFileUrlMainGuard,
  "no-url-pathname-as-path": noUrlPathnameAsPath,
  "no-spawn-shim-without-shell": noSpawnShimWithoutShell,
  "no-dev-null": noDevNull,
  "no-process-env-home": noProcessEnvHome,
};

const plugin = {
  meta: { name: pkg.name, version: pkg.version, namespace: "winproof" },
  rules,
  configs: {},
};

plugin.configs.recommended = {
  name: "winproof/recommended",
  plugins: { winproof: plugin },
  rules: Object.fromEntries(Object.keys(rules).map((name) => [`winproof/${name}`, "error"])),
};

export { rules };
export default plugin;
