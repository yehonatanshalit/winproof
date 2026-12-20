/** Finds file names in a git repository that Windows cannot have, so that cloning it there goes wrong. */

import { nameProblem, printable } from "./utils/names.cjs";

export const NAME_RULE = "portable-file-names";
export const LINK_RULE = "no-tracked-symlink";

/**
 * @param {{ mode: string, path: string }[]} files as git tracks them, with '/' between folders
 * @returns {{ path: string, rule: string, message: string, certain: boolean }[]} `certain` is true when git cannot
 *   write any file of the repository because of this one
 */
export function checkFileNames(files) {
  const found = [];
  const reported = new Set();
  const spellings = new Map();
  for (const { path } of files) {
    const parts = path.split("/");
    parts.forEach((name, i) => {
      const full = parts.slice(0, i + 1).join("/");
      const problem = nameProblem(name);
      if (problem && !reported.has(full)) {
        reported.add(full);
        const message = `Windows cannot have a file or folder named '${printable(name)}': ${problem}. 'git clone' stops with "invalid path" there and leaves an empty folder. Rename it.`;
        found.push({ path: full, rule: NAME_RULE, message, certain: true });
      }
      const key = full.toLowerCase();
      const first = spellings.get(key);
      if (first === undefined) spellings.set(key, full);
      else if (first !== full && !reported.has(key)) {
        reported.add(key);
        const message =
          i === parts.length - 1
            ? `'${first}' and '${full}' differ only in case. On Windows and macOS only one of them is written when the repository is cloned. Rename one.`
            : `The folders '${first}' and '${full}' differ only in case. On Windows and macOS they become one folder. Use one spelling.`;
        found.push({ path, rule: NAME_RULE, message, certain: false });
      }
    });
  }
  const links = files.filter((f) => f.mode === "120000").map((f) => f.path);
  return { names: found, links };
}

/** One message for all `links`. `isAgentFile`: the first one holds instructions for an AI agent. */
export function linkMessage(links, isAgentFile) {
  const others = links.slice(1, 4).join(", ") + (links.length > 4 ? ", ..." : "");
  const more = links.length > 1 ? ` (${links.length - 1} more: ${others})` : "";
  const what = `This is a symbolic link${more}. With its default setting (core.symlinks=false), Git for Windows writes a link as a small text file with the path of its target.`;
  if (!isAgentFile) return `${what} Use a real file.`;
  return `${what} An AI agent on Windows then reads that path and not your instructions. In CLAUDE.md write '@AGENTS.md' to include the other file. A skills folder has to be a real folder.`;
}
