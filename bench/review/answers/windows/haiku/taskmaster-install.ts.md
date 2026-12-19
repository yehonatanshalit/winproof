1. Line 146: `spawn('npm', ...)` fails on Windows, where npm is `npm.cmd` and the environment is win32. Use `shell: true` or resolve the `.cmd` path. The same applies to line 257.
2. Line 229: On spawn failure, Node can emit both `error` and `close`, so the failure is logged twice, `progressBar.stop()` runs twice, and the `close` handler can call `progressBar.update` after stop. Track a settled flag.
3. Line 146: If `spawn` throws synchronously inside the Promise executor, the `setInterval` started at line 95 is never cleared, so the timer leaks and keeps the process alive. The spinner at line 248 has the same problem in `performDirectNpmInstall`.
4. Lines 38-47: Substring matching gives false phase detections. For example, `bin` matches paths like `...\npm\bin`, and `done`, `tree`, and `fetch` match unrelated output. Because the phase only ratchets forward (line 160), one false match permanently skips ahead.
5. Line 349: The tarball path is predictable (`task-master-ai-<version>.tgz`) in the shared temp directory. Concurrent runs collide, and another local user could plant or replace the file before `npm install -g` runs.
6. Lines 341-366: The tarball is installed globally without verifying an integrity or checksum value from `tarballInfo`. I can't see `download.js`, so this depends on whether it exposes one.
7. Line 132: `Math.min(..., 95)` has no lower bound. When npm reports a phase earlier than the time estimate, `phaseElapsed` is negative, so `phaseProgress` is negative.
8. Line 326: `process.env.CI` is truthy for the string `"false"`, so `CI=false` disables auto-update.
9. Lines 204 and 377: The success message is printed twice, once in `installFromTarball` and again in `performAutoUpdate`.
10. Lines 353-363: When the download fails, a partially written tarball at `tarballPath` is not removed.
11. Lines 198-200 and 234: Cleanup is inconsistent. The `existsSync` check before `unlink` is redundant, and the `error` path doesn't check at all.
12. Lines 211-219: The error filter is case-sensitive, includes `WARN` on failure, and prints nothing if no line matches, so the real cause can be silently dropped.
13. Lines 274-278: The stdout handler changes the spinner text on any output, and with `--loglevel=warn` there is almost no stdout, so the spinner shows no meaningful progress.
14. Line 100: `estimatedTotalTime` is a hard-coded 10 seconds, so the time-based bar is only a rough guess and can sit at 95% for long installs.
