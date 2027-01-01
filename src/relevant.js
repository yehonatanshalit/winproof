import { DEFAULT_SHIMS } from "./rules/no-spawn-shim-without-shell.js";
import { POSIX_COMMANDS } from "./utils/shell.cjs";

/**
 * A quick look at a file's text, to skip the slow part (parsing) when no rule can report anything in it.
 *
 * Each test is true for the code in which its rule finds a problem, and for some other code: the rule
 * itself decides. The rule tests check this for every invalid example. Only code that is written in an
 * odd way on purpose, such as a comment between a function and its argument, can be missed.
 */

const PATH_MODULE = /["'`](?:node:)?path["'`]/;
const FS_MODULE = /["'`](?:node:)?(?:fs|fs\/promises|fs-extra|graceful-fs)["'`]/;
const CHILD_PROCESS = /["'`](?:node:)?child_process["'`]/;
const MODULE_URL = /\bmeta\s*\.\s*url\b/;
const NATIVE_PATH =
  /["'`](?:node:)?path["'`]|\b__(?:dir|file)name\b|\bfileURLToPath\b|\bcwd\b|\bmeta\s*\.\s*(?:dir|file)name\b|\brequire\s*\.\s*resolve\b/;
const POSIX_COMMAND = new RegExp(
  `["'\`](?:${[...POSIX_COMMANDS].join("|")}|/(?:usr/(?:local/)?)?s?bin/[^"'\`]*)["'\`]`,
);

const SHIM = new RegExp(`\\b(?:${DEFAULT_SHIMS.join("|")})\\b|\\.(?:cmd|bat)\\b|\\.bin\\b`, "i");

const all =
  (...patterns) =>
  (text) =>
    patterns.every((p) => (typeof p === "function" ? p(text) : p.test(text)));
const any =
  (...patterns) =>
  (text) =>
    patterns.some((p) => (typeof p === "function" ? p(text) : p.test(text)));

/** @type {Record<string, (text: string) => boolean>} */
export const canReport = {
  "no-file-url-main-guard": all(MODULE_URL, /\bargv\b/, /\[\s*1\s*\]/, /file:|\b(?:endsWith|includes)\b/),
  "no-url-pathname-as-path": all(
    MODULE_URL,
    any(/\bpathname\b/, /\burl\s*(?:\?\.|\.|\[)\s*["'`]?(?:replace|replaceAll|slice|substr|substring)\b/),
  ),
  "no-spawn-shim-without-shell": all(CHILD_PROCESS, SHIM),
  "no-spawn-script-file": all(CHILD_PROCESS, /\.(?:[cm]?js|sh|bash|zsh|py|rb|pl)["'`]/),
  "no-unquoted-path-in-command": all(
    CHILD_PROCESS,
    any(/\bexec(?:Sync)?\b/, /\bshell\b/),
    any(NATIVE_PATH, /\bexecPath\b/),
  ),
  "no-posix-shell-command": all(CHILD_PROCESS, any(/\bexec(?:Sync)?\b/, POSIX_COMMAND)),
  "no-dev-null": any(/dev\\?\/null/),
  "no-process-env-home": all(/\bHOME\b/, /\benv\b/),
  // A path never starts with a quoted string: import("./file.js") is fine.
  "no-import-absolute-path": all(/\bimport\s*\((?!\s*(?:["']|`[^$]))/, NATIVE_PATH),
  "no-colon-in-filename": all(/\btoISOString\b/, any(PATH_MODULE, FS_MODULE, /\.[a-z][a-z0-9]{1,4}`/i)),
  "no-split-path-by-slash": any(
    all(/\bsplit["'`\]]*\s*\(\s*["'`]:["'`]/, /\b(?:NODE_)?PATH\b/),
    all(NATIVE_PATH, /\b(?:split|indexOf|lastIndexOf)["'`\]]*\s*\(\s*["'`]\\?\/["'`]/),
    all(NATIVE_PATH, /\b(?:startsWith|replace)\b/, /\+\s*["'`]\\?\/["'`]|\}\\?\/`/),
  ),
  "no-posix-only-path": any(
    all(/["'`]\\?\/tmp(?:\\?\/|["'`$])/, any(PATH_MODULE, FS_MODULE)),
    all(/\blisten\b/, /\.sock(?:et)?["'`]/),
  ),
  "no-unescaped-shell-args": all(any(CHILD_PROCESS, /["'`]cross-spawn["'`]/), any(/\bshell\b/, /["'`]\/[ck]["'`]/i)),
  "no-powershell-interpolation": all(/powershell|pwsh/i, /\$\{|\+/),
  "no-slash-only-path-check": all(
    any(PATH_MODULE, FS_MODULE),
    any(/["'`](?:\.\.)?\/(?:\.\.)?["'`]/, /\\\/[^\n]{0,20}\/[a-z]*\.test\b/),
    /\b(?:includes|indexOf|startsWith|search|test)\b/,
  ),
  "no-folder-prefix-check": all(PATH_MODULE, /![^\n]*\bstartsWith\b|!\s*\w[^;]{0,200}\bstartsWith\b/),
  "no-native-path-in-glob": all(/["'`](?:glob|fast-glob|globby|tinyglobby)["'`]/, NATIVE_PATH),
  "no-native-path-in-code": any(
    all(NATIVE_PATH, /\b(?:from|import|require(?:\.resolve)?)\s*\(?\s*\\?["'`]\$\{/),
    // A value between quotes, in a text that is a line of code or is used as code.
    all(
      /(?:["']|\\`)[^"'`\n]*\$\{|["'`]{2}\s*\+/,
      any(
        all(NATIVE_PATH, /["'`;\n]\s*(?:export\s+)?(?:const|let|var|import|default|(?:module\.)?exports)\b/),
        /\b(?:writeFile|outputFile)(?:Sync)?\b|\beval\s*\(|\bFunction\s*\(|["'](?:-e|--eval|-p|--print|-pe)["']/,
      ),
    ),
  ),
  "no-slash-as-absolute-path": all(PATH_MODULE, /["'`]\/["'`]/, /\bjoin\b/, /\bstartsWith\b|\[\s*0\s*\]|\bcharAt\b/),
  "no-colon-in-path-list": all(/\b(?:NODE_)?PATH\b/, /\benv\b/i, /["'`]:["'`]|\}:|:\$\{|:["'`]/),
  "no-symlink-without-fallback": all(FS_MODULE, /\bsymlink(?:Sync)?\b/),
  "no-posix-process-api": any(/\bprocess\s*\.\s*(?:[gs]ete?[ug]id|[gs]etgroups|initgroups)\b/),
  "no-kill-process-group": any(/\bkill\b[^(]{0,40}\(\s*(?:[-(]|\/[*/])/),
};

/** @param {string} text the source of a file */
export const mayHaveProblem = any(...Object.values(canReport));
