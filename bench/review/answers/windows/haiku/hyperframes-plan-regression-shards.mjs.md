Line numbers count from the first line of the file.

1. Line 248: `import.meta.url === \`file://${process.argv[1]}\`` never matches on Windows, where `import.meta.url` is `file:///C:/...` and `argv[1]` has backslashes. `main()` silently never runs and the script exits 0 with no output. It also breaks for paths containing spaces or other characters that need URL-encoding. Use `pathToFileURL(process.argv[1]).href`.
2. Line 71: a top-level fixture named `distributed` is treated as a container directory and skipped.
3. Lines 66-78: no duplicate check across `tests/<name>` and `tests/distributed/<name>`. Two fixtures with the same bare name both land in `onDisk`, pass the unaccounted check, and get scheduled twice in different shards, or the harness CLI becomes ambiguous.
4. Lines 88, 125, 135, 162, 172: `in` and `timings[name]` check the prototype chain. A fixture directory named `constructor`, `toString`, etc. counts as "scheduled" without being in the JSON. `timings["constructor"]` returns a function, which yields NaN in the sort and string concatenation in the shard totals. Use `Object.hasOwn` or `Map`.
5. Lines 192-196: the lambda-local bin is one shard holding every lambda fixture, and it is packed independently of the other shards. It can become the wall-clock-setting worst shard without any balancing, and those fixtures run twice.
6. Lines 230-231: with an empty plan, `Math.max`/`Math.min` return `-Infinity`/`Infinity`. `planShards` also never errors when nothing is scheduled (for example, everything excluded), so the workflow gets an empty matrix instead of a clear failure.
7. Lines 114-116: `schedule.shardCount` and `schedule.distributedShardCount` are not validated. A value of 0 causes `bins[0]` to be undefined and a `TypeError` at line 92. Only the CLI flag is validated (lines 219-222).
8. Lines 145-147: the stale check ignores keys in `distributed`, `nightly`, and `lambdaLocal`. A stale entry there that is not in `timings` is reported by the misdeclared check as "not scheduled", which is misleading. It should be reported as "no longer exists".
9. Line 118: if `tests/` is missing, `readdirSync` throws a raw ENOENT with no context.
