L353: The tarball is downloaded and installed globally with `npm install -g` without any visible integrity check. Verify it against the registry's shasum/integrity, if `download.js` doesn't already do so.
L146: `spawn('npm', ...)` fails with ENOENT on Windows, where npm is `npm.cmd`. Use `shell: true` or resolve the command per platform. The same applies to L257.
L131: When npm output jumps the phase forward, `phaseStartTime` (L121-127) is still computed from the time-based estimate, so `phaseElapsed` goes negative. Progress then freezes until the elapsed clock catches up, which can take several seconds.
L146: If `spawn` throws synchronously, the `setInterval` started at L95 is never cleared, so the process may not exit.
L190 and L229: Node can emit both `error` and `close` for a failed spawn. The `close` handler then runs after the bar is stopped, printing "Installation failed" twice and calling `update` on a stopped bar. The same pattern appears at L284 and L306, where `resolve` and the spinner can run twice.
L350: The tarball name is fixed per version in the shared temp directory. Two concurrent runs race: one run's `close` handler at L199 can delete the tarball the other is still installing. A stale file from an earlier run can also be reused.
L44: The keyword matching is substring-based, so `bin` matches words like "binary" or "combined" and `done` can match unrelated text. Because the bar only moves forward (L137), one false match jumps it ahead permanently.
L100: The 10-second total is hard-coded. Slower installs sit at the 95% cap for most of their duration, and the bar's pace doesn't reflect real progress.
L198-200: `existsSync` followed by an async `unlink` is redundant and racy, and `unlink` errors are silently ignored.
L216: `line.includes('error')` is case-sensitive, so lines like `Error: ...` are dropped from the failure output.
L326-328: `process.env.CI` is truthy for any non-empty string, including `"false"` or `"0"`, so those values also skip auto-update.
L174 and L281: `errorOutput` grows without bound for long-running installs.
