import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { RuleTester } from "eslint";
import tsParser from "@typescript-eslint/parser";
import { canReport } from "../src/relevant.js";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;
RuleTester.afterAll = after;

/** Also checks that the CLI would not skip an invalid example as having nothing to report. */
class Tester extends RuleTester {
  run(title, rule, tests) {
    const name = title.split(" ")[0];
    it(`${title}: the CLI reads every invalid example`, () => {
      // The CLI runs the rules without options.
      for (const { code, options } of tests.invalid) assert.ok(options || canReport[name](code), code);
    });
    super.run(title, rule, tests);
  }
}

export const esm = new Tester({
  languageOptions: { ecmaVersion: "latest", sourceType: "module" },
});

export const cjs = new Tester({
  languageOptions: { ecmaVersion: "latest", sourceType: "commonjs" },
});

export const ts = new Tester({
  languageOptions: { parser: tsParser, ecmaVersion: "latest", sourceType: "module" },
});
