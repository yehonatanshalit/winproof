import assert from "node:assert/strict";
import { it } from "node:test";
import { checkFileNames, linkMessage } from "../src/repo-files.js";

const check = (...paths) => checkFileNames(paths.map((path) => ({ mode: "100644", path })));

it("finds names that Windows cannot have", () => {
  for (const path of ["src/aux.ts", "con/index.js", "lib/nul", "COM1", "what?.md", "a:b.txt", "foo.", "dir /x.js"]) {
    const { names } = check("README.md", path);
    assert.equal(names.length, 1, path);
    assert.equal(names[0].certain, true);
  }
});

it("accepts ordinary names that look like them", () => {
  const { names } = check("src/auxiliary.ts", "console.js", ".gitignore", "com10", "nullable.js", "a..b", "lib/com.js");
  assert.deepEqual(names, []);
});

it("reports a bad folder once", () => {
  assert.equal(check("aux/a.js", "aux/b.js").names.length, 1);
});

it("finds names that differ only in case", () => {
  const { names } = check("README.md", "docs/a.md", "Readme.md");
  assert.equal(names.length, 1);
  assert.equal(names[0].path, "Readme.md");
  assert.equal(names[0].certain, false);
  assert.equal(check("src/Button/a.js", "src/button/b.js").names.length, 1);
});

it("finds links", () => {
  const { links } = checkFileNames([
    { mode: "120000", path: "CLAUDE.md" },
    { mode: "100644", path: "AGENTS.md" },
  ]);
  assert.deepEqual(links, ["CLAUDE.md"]);
  assert.match(linkMessage(links, true), /@AGENTS\.md/);
  assert.match(linkMessage(["a", "b", "c"], false), /2 more: b, c/);
});
