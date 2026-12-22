import { readFileSync } from "node:fs";
import noColonInFilename from "./rules/no-colon-in-filename.js";
import noColonInPathList from "./rules/no-colon-in-path-list.js";
import noDevNull from "./rules/no-dev-null.js";
import noFileUrlMainGuard from "./rules/no-file-url-main-guard.js";
import noFolderPrefixCheck from "./rules/no-folder-prefix-check.js";
import noImportAbsolutePath from "./rules/no-import-absolute-path.js";
import noKillProcessGroup from "./rules/no-kill-process-group.js";
import noNativePathInCode from "./rules/no-native-path-in-code.js";
import noNativePathInGlob from "./rules/no-native-path-in-glob.js";
import noPosixOnlyPath from "./rules/no-posix-only-path.js";
import noPosixProcessApi from "./rules/no-posix-process-api.js";
import noPosixShellCommand from "./rules/no-posix-shell-command.js";
import noPowershellInterpolation from "./rules/no-powershell-interpolation.js";
import noProcessEnvHome from "./rules/no-process-env-home.js";
import noSlashAsAbsolutePath from "./rules/no-slash-as-absolute-path.js";
import noSlashOnlyPathCheck from "./rules/no-slash-only-path-check.js";
import noSpawnScriptFile from "./rules/no-spawn-script-file.js";
import noSpawnShimWithoutShell from "./rules/no-spawn-shim-without-shell.js";
import noSplitPathBySlash from "./rules/no-split-path-by-slash.js";
import noSymlinkWithoutFallback from "./rules/no-symlink-without-fallback.js";
import noUnescapedShellArgs from "./rules/no-unescaped-shell-args.js";
import noUnquotedPathInCommand from "./rules/no-unquoted-path-in-command.js";
import noUrlPathnameAsPath from "./rules/no-url-pathname-as-path.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

const rules = {
  "no-file-url-main-guard": noFileUrlMainGuard,
  "no-url-pathname-as-path": noUrlPathnameAsPath,
  "no-spawn-shim-without-shell": noSpawnShimWithoutShell,
  "no-spawn-script-file": noSpawnScriptFile,
  "no-unquoted-path-in-command": noUnquotedPathInCommand,
  "no-dev-null": noDevNull,
  "no-process-env-home": noProcessEnvHome,
  "no-import-absolute-path": noImportAbsolutePath,
  "no-colon-in-filename": noColonInFilename,
  "no-posix-shell-command": noPosixShellCommand,
  "no-split-path-by-slash": noSplitPathBySlash,
  "no-posix-only-path": noPosixOnlyPath,
  "no-kill-process-group": noKillProcessGroup,
  "no-posix-process-api": noPosixProcessApi,
  "no-unescaped-shell-args": noUnescapedShellArgs,
  "no-powershell-interpolation": noPowershellInterpolation,
  "no-folder-prefix-check": noFolderPrefixCheck,
  "no-slash-only-path-check": noSlashOnlyPathCheck,
  "no-native-path-in-glob": noNativePathInGlob,
  "no-native-path-in-code": noNativePathInCode,
  "no-slash-as-absolute-path": noSlashAsAbsolutePath,
  "no-colon-in-path-list": noColonInPathList,
  "no-symlink-without-fallback": noSymlinkWithoutFallback,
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
