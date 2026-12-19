import { isInsidePlatformCheck, isNativePath } from "../utils/ast.js";

// What comes right before the value: import x from "...", import("..."), require("..."), import "...".
const BEFORE =
  /(?:\b(?:import|export)\b[^;"'`]*\bfrom\s*|\bimport\s*\(\s*|(?:^|[;\n])\s*import\s*|\brequire(?:\.resolve)?\s*\(\s*)["'`]$/;

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow native paths in generated import statements",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-native-path-in-code.md",
    },
    schema: [],
    messages: {
      code: "On Windows this puts a path such as C:\\new\\app into generated code, where '\\n' is a line break and '\\a' is 'a', so the import fails. Use JSON.stringify(pathToFileURL(file).href), or replace '\\' with '/' in a relative path.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      TemplateLiteral(node) {
        node.expressions.forEach((value, i) => {
          if (!BEFORE.test(node.quasis[i].value.cooked ?? "")) return;
          if (isNativePath(value, sourceCode) && !isInsidePlatformCheck(node, sourceCode)) {
            context.report({ node: value, messageId: "code" });
          }
        });
      },
    };
  },
};
