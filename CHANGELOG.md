# Changelog

## 0.2.1

- Much faster on large projects: files in which no rule can find anything are no longer parsed, and the
  rest is checked by several workers. Backstage (8,000 files) went from 23 to 4 seconds, and Qwen Code
  (17,000 files) from 184 to 42. The results are the same.
- In a folder that is not a git repository, every `package.json` is checked, not only the first one, and the
  number of checked files is right.

## 0.2.0

- **Claude Code plugin**: checks each file right after Claude writes it, and has Claude fix what is found.
  `winproof hook` is the command behind it.
- **GitHub Action**: `uses: yehonatanshalit/winproof@v0`, with annotations on the changed lines of a pull request.
- `--since <ref>` only reports lines changed since the branch left `<ref>`.
- Seven new checks: `no-import-absolute-path`, `no-split-path-by-slash`, `no-posix-shell-command`,
  `no-colon-in-filename`, `no-posix-only-path`, `no-kill-process-group`, and the scripts in `package.json`
  (`no-posix-npm-script`).
- `no-spawn-shim-without-shell` follows commands through helper functions, and reports files in
  `node_modules/.bin` and names such as `` `npm${isWindows ? ".cmd" : ""}` ``.
- Problems in tests, fixtures and benchmarks are counted but no longer shown. Use `--tests` to see them.
- Fewer false alarms: platform checks kept in variables, early returns, lookup tables and callers are understood,
  `process.env.HOME` next to `USERPROFILE` or `homedir()` is fine, and so is `/dev/null` as an argument for git.
- Fixed: files outside the current folder were skipped without a message.

## 0.1.0

First release.
