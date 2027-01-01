# How many popular Node.js projects have a Windows bug?

Done in December 2026. **37 of 200 (18.5%) had at least one bug that breaks something for users on Windows.**

The rules for choosing and counting were written down before the first scan. One correction was made before any result was read:
26 projects had been left out by mistake, because npm's download API refused some of the requests.

## Which projects

The 200 GitHub repositories with the most stars that fit all of this:

- JavaScript or TypeScript, not archived, not a fork, with a push in the last three months.
- They publish a command line tool on npm (a package with `bin`) with at least 1,000 downloads in the last week.
- The package does not say that it does not support Windows.

The smallest of them has more than 15,000 stars. Together that is 762,236 files.

## What was counted

- winproof ran with its default settings. Only code that users run counts, not the project's own build scripts, tests, docs or
  examples. Security findings were left out.
- **A report from the tool is not a bug.** Every one of the 37 was confirmed by reading the code around it. Six were also run on
  Windows 11 and failed there.
- When it was not clear, it did not count.

## Results

- **37 of 200** projects have a bug for users on Windows.
- The most common one, in 12 of the 37: starting `npm`, `npx` or `pnpm` without a shell. On Windows these are `.cmd` files, so it
  fails with `ENOENT` or `EINVAL`.
- Other examples: `import()` with an absolute path, `PATH` split at `:`, symbolic links that need administrator rights, a file
  name with colons, and `HOME`, which is usually not set there.

## Limits

- The number is a lower bound. It only has what winproof can find.
- 15 of the 200 projects were used while winproof was developed. Without them it is 31 of 185 (16.8%).
- Most raw reports in code that users run were in code that never runs on Windows, because another file checks the system first.
  That is why all 37 were read one by one. Expect to do the same with the reports for your project.
- winproof was changed afterwards with what was learned here, so these projects cannot be used to measure its accuracy.
- The author of winproof did the counting. No one else checked it.

There is no list of names here. The projects get pull requests or reports, one at a time.
