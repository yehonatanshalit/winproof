Bugs in `aws-device-farm-index.js`, most important first:

1. **Line 410:** `runSettings.appArn = appArn` assigns `null` when no app is supplied (`uploadFile` returns `null`). `ScheduleRun` then gets `appArn: null`, which can fail validation for test types that don't need an app. Only assign it when the input was set, as the other three ARNs do.
2. **Line 25:** `new DeviceFarmClient()` has no region. On your Mac a region may come from `~/.aws/config`, but on Linux CI without `AWS_REGION` it fails with "Region is missing". Device Farm is only in `us-west-2`, so set it explicitly.
3. **Line 426:** The console URL uses `process.env.AWS_REGION`, so it becomes `https://undefined.console.aws.amazon.com/...` whenever that variable is unset, which is the same Mac vs CI difference as above.
4. **Lines 444-447:** The outputs (arn, status, result, artifactFolder) are set only after the artifact download. If a download throws, the action fails with no outputs. Set them right after `scheduleRun`.
5. **Lines 373-374:** `parseInt` without a radix returns `NaN` for an empty input. `setTimeout(r, NaN)` then fires after about 1 ms, so the upload and run polling loops hammer the API. Default the interval and validate it.
6. **Line 46:** On macOS's case-insensitive filesystem, a path with the wrong case resolves, but on Linux CI it doesn't. `resolveRepositoryPath` then returns `null` and falls back to a Device Farm lookup that fails with a misleading "No Upload" error.
7. **Line 234:** The failure message prints `status` (always "FAILED") and `metadata`. The useful text is in `upload.message`.
8. **Lines 305-306 and 440:** `Promise.all` runs every `listSuites`, `listTests` and artifact download at once with no concurrency limit. A large run can hit API throttling, `EMFILE` or memory pressure.
9. **Lines 408 and 257:** If an upload or the run throws, `core.endGroup()` is never called and the log group stays open. Use `try/finally`.
10. **Line 406:** The uploads start at lines 399-405 before `startGroup("Uploading files")`, so their logs fall outside the group.
11. **Lines 230 and 254:** The loops sleep after the final status check, adding one useless poll interval. They also have no timeout, so a run stuck in a non-terminal state polls forever.
12. **Lines 312, 319 and 352:** A missing lookup entry silently produces `undefined/...` in the path, so artifacts land in an `undefined` folder instead of raising an error.
13. **Line 461:** The `import.meta.url === \`file://${process.argv[1]}\`` check fails for paths containing spaces or other URL-encoded characters, or when `argv[1]` is a symlink (for example macOS `/tmp` → `/private/tmp`). `run()` then silently never executes. Compare with `pathToFileURL(realpathSync(process.argv[1])).href`.
14. **Line 47:** The bare `catch` treats every `realpathSync` error (`EACCES`, `ELOOP`, and so on) as "file not found" and falls through to the Device Farm lookup, which hides the real cause.
15. **Lines 379 and 401:** A missing `projectArn` or `test` in the settings JSON causes an unhelpful `TypeError` such as "Cannot read properties of undefined". Validate the required fields first.
16. **Line 337:** The `"ALL"` check is case-sensitive and only matches when it is the sole entry. `all` or `ALL,LOG` silently filters everything out.
