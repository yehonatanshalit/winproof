# Do the security rules find real vulnerabilities?

Sometimes. They point at 6 of 28, and most of the misses are out of reach for a tool that reads code without knowing its purpose.

## Method

- From the npm advisories that GitHub has reviewed (8,373 on 2026-12-20), we picked 28 whose description depends on Windows or
  on the difference between `/` and `\`, and whose package contains the affected JavaScript. Picked by hand.
- For each one we took the last vulnerable version from npm and the first fixed one, and ran the four security rules on the published code.
- **Points at it**: a rule reports the line that the advisory is about. Reports about other lines do not count.
- **Tells it apart**: it also stops reporting that line in the fixed version.
- 12 were used to write the rules. The other 16 were not looked at until the rules were done.

## Results

| Vulnerabilities                                             | Points at it | Tells it apart |
| ----------------------------------------------------------- | ------------ | -------------- |
| The 12 used to write the rules                              | 4            | 4              |
| The 16 not seen before, on first run                        | 1            | 0              |
| All 28, after one more rule was written for what was missed | 6            | 5              |

The second line is the honest measure of how well the rules do on code they were not made for. The last one is not, because
`no-folder-prefix-check` was written after looking at the misses.

| Advisory                                                                 | Package                        | Rule                        |
| ------------------------------------------------------------------------ | ------------------------------ | --------------------------- |
| [GHSA-vrhw-v2hw-jffx](https://github.com/advisories/GHSA-vrhw-v2hw-jffx) | signalk-server 2.20.2          | no-slash-only-path-check    |
| [GHSA-c27g-q93r-2cwf](https://github.com/advisories/GHSA-c27g-q93r-2cwf) | launch-editor 2.8.2            | no-unescaped-shell-args     |
| [GHSA-q69g-4hcv-6jg4](https://github.com/advisories/GHSA-q69g-4hcv-6jg4) | @cyclonedx/cyclonedx-npm 5.0.0 | no-unescaped-shell-args     |
| [GHSA-wphj-fx3q-84ch](https://github.com/advisories/GHSA-wphj-fx3q-84ch) | systeminformation 5.27.13      | no-powershell-interpolation |
| [GHSA-29gp-92wp-94q8](https://github.com/advisories/GHSA-29gp-92wp-94q8) | react-dev-utils 5.0.1          | no-unescaped-shell-args (1) |
| [GHSA-7g7c-h8rr-7p6q](https://github.com/advisories/GHSA-7g7c-h8rr-7p6q) | @angular/ssr 20.3.35           | no-folder-prefix-check (2)  |

1. Also reported in the fixed version: the fix allows only safe file names further up, which the rule does not see.
2. The rule written afterwards.

Not found:

[hono 4.12.24](https://github.com/advisories/GHSA-wwfh-h76j-fc44),
[@hono/node-server 1.19.14](https://github.com/advisories/GHSA-frvp-7c67-39w9),
[launch-editor 2.14.0](https://github.com/advisories/GHSA-v6wh-96g9-6wx3),
[@aiondadotcom/mcp-ssh 1.3.4](https://github.com/advisories/GHSA-p4h8-56qp-hpgv),
[@bitbonsai/mcpvault 0.11.3](https://github.com/advisories/GHSA-j99q-93c9-h869),
[@pnpm/store.cafs 1000.1.1](https://github.com/advisories/GHSA-6x96-7vc8-cm3p),
[webcrack 2.14.0](https://github.com/advisories/GHSA-ccqh-278p-xq6w),
[gemini-mcp-tool 1.1.5](https://github.com/advisories/GHSA-4h5r-5jm8-jxjm),
[@vitest/mocker 5.0.2](https://github.com/advisories/GHSA-xp26-3454-mjgp),
[@react-native-community/cli-server-api 18.0.0](https://github.com/advisories/GHSA-399j-vxmf-hjvr),
[ftp-srv 4.3.4](https://github.com/advisories/GHSA-pmw4-jgxx-pcq9),
[resolve-path 1.3.3](https://github.com/advisories/GHSA-62g9-6hw5-rwfp),
[tree-kill 1.2.1](https://github.com/advisories/GHSA-j7fq-p9q7-5wfv),
[windows-cpu 0.1.4](https://github.com/advisories/GHSA-63m4-fhf2-cmf7),
[node-windows 0.1.14](https://github.com/advisories/GHSA-53xv-c2hx-5w6q),
[isomorphic-git 1.38.6](https://github.com/advisories/GHSA-6fxm-h49m-4fg3),
[ep_etherpad-lite 1.8.14](https://github.com/advisories/GHSA-mc8w-wjhw-45x5),
[tar 6.1.8](https://github.com/advisories/GHSA-5955-9wpr-37jh),
[vite 5.4.20](https://github.com/advisories/GHSA-93m4-6634-74q7),
[openclaw 2026.2.17](https://github.com/advisories/GHSA-7fcc-cw49-xm78),
[systeminformation 5.33.15](https://github.com/advisories/GHSA-3f7j-7jwc-fxfj),
[openclaw 2026.1.30](https://github.com/advisories/GHSA-qrq5-wjgg-rvqw).

Why they are missed: the list of forbidden names is incomplete (`.git::$INDEX_ALLOCATION`, `.Git`, 8.3 names), the escaping is there but
forgets a character (`%`, curly quotes), the command is one string that comes from a caller, or the check and the use of the path are
in different files.
