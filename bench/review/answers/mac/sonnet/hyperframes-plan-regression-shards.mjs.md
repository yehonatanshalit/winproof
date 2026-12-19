Line numbers are from my own count of the file. I haven't run anything, so each item is from reading the code.

1. **L247**: The main guard `import.meta.url === \`file://${process.argv[1]}\`` compares a percent-encoded URL to a raw path. It silently does nothing if the path has a space or other special character, or if the script is reached through a symlink. CI then gets empty output and an empty matrix, with no error. Use `pathToFileURL(process.argv[1]).href` from `node:url`.
2. **L71-73, L67-77**: A fixture at `tests/foo` and one at `tests/distributed/foo` both surface as `foo`. `onDisk` then has duplicates, the fixture is scheduled twice, and the schedule can't tell the two apart. Dedupe, and throw on a name collision.
3. **L125, L135, L145, L171-172, L177-178, L192**: The `name in obj` checks on JSON-parsed objects also match inherited properties. A fixture named `constructor`, `toString` or `valueOf` is treated as already scheduled or excluded, which defeats the drift check. Use `Object.hasOwn(obj, name)`.
4. **L89**: `localeCompare` as the tie-break depends on the ICU and locale data, which can differ between your Mac and the Linux CI runner. The same inputs can then produce different shard assignments. Use a plain code-unit comparison, as `.sort()` at L77 does.
5. **L218**: `--shards=4` is not recognised, so the flag is ignored and the default shard count is used with no error.
6. **L58**: macOS filesystems are usually case-insensitive and Linux ones are not. `existsSync` on `Meta.json` or `src/Index.html` passes locally but fails in CI, so a fixture is discovered on your Mac and missing in CI. The same applies to directory-name case.
7. **L94**: A non-numeric timing in the schedule, such as the string `"120"`, makes `+=` concatenate strings and corrupts the bin weights. Validate that each timing is a finite number.
8. **L114-116**: `schedule.shardCount` and `schedule.distributedShardCount` are not validated, unlike `--shards`. A value of 0 or a non-integer crashes `packShards` with a confusing `TypeError` at L92.
9. **L229-230**: With `--pretty` and an empty plan, `Math.max()` and `Math.min()` return `-Infinity` and `Infinity`, so the summary line prints nonsense.
10. **L22**: The usage comment names `scripts/plan-regression-shards.mjs`, but the file is `hyperframes-plan-regression-shards.mjs`.
