import { containsNode, isArgv1, isImportMetaUrl, propertyName, staticString } from "../utils/ast.js";
import { addImports, isNameTaken } from "../utils/imports.js";

const COMPARISONS = new Set(["===", "==", "!==", "!="]);
const HELPER_NAMES = ["isMainModule", "isEntryModule", "isMainScript"];

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow building a file URL from process.argv[1] by hand to detect the main module",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-file-url-main-guard.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      handBuilt:
        "This main-module check is never true on Windows, nor when the path has a space or goes through a symlink (npm bin links, macOS /tmp): `file://` + a path is not the module URL. Compare with pathToFileURL(realpathSync(process.argv[1])).href, or use import.meta.main on Node 22.18+ and 24.2+.",
      substring:
        "import.meta.url is a URL and process.argv[1] is a path; on Windows they never match. Compare with pathToFileURL(realpathSync(process.argv[1])).href, or use import.meta.main on Node 22.18+ and 24.2+.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;
    const keys = sourceCode.visitorKeys;

    /** A string built from "file://" and something that contains process.argv[1]. */
    function isHandBuiltUrl(node) {
      if (node.type === "TemplateLiteral") {
        return (
          node.quasis[0].value.cooked.startsWith("file:") &&
          node.expressions.some((e) => containsNode(e, isArgv1, keys))
        );
      }
      if (node.type === "BinaryExpression" && node.operator === "+") {
        const parts = flattenConcat(node);
        const head = staticString(parts[0]);
        return head !== null && head.startsWith("file:") && parts.slice(1).some((p) => containsNode(p, isArgv1, keys));
      }
      return false;
    }

    /** `file://${process.argv[1]}` or "file://" + process.argv[1], exactly. */
    function isSimpleForm(node) {
      if (node.type === "TemplateLiteral") {
        return (
          node.expressions.length === 1 &&
          isArgv1(node.expressions[0]) &&
          node.quasis[1].value.cooked === "" &&
          /^file:\/\/\/?$/.test(node.quasis[0].value.cooked)
        );
      }
      const parts = node.type === "BinaryExpression" ? flattenConcat(node) : [];
      return parts.length === 2 && /^file:\/\/\/?$/.test(staticString(parts[0]) ?? "") && isArgv1(parts[1]);
    }

    /** A helper this rule added earlier in the file, found by its body. */
    function existingHelper() {
      for (const node of sourceCode.ast.body) {
        if (node.type !== "FunctionDeclaration" || !node.id) continue;
        const text = sourceCode.getText(node);
        if (text.includes("realpathSync(process.argv[1])") && text.includes("import.meta.url")) return node.id.name;
      }
      return null;
    }

    function fixTo(negate, replaceNode) {
      return (fixer) => {
        let name = existingHelper();
        let plan;
        if (name) {
          plan = { fixes: [] };
        } else {
          name = HELPER_NAMES.find((n) => !isNameTaken(sourceCode, sourceCode.ast, n));
          if (!name) return null;
          const needs = [
            { module: "fs", name: "realpathSync" },
            { module: "url", name: "pathToFileURL" },
          ];
          // Plan twice: once to learn the local names, once with the helper that uses them.
          const probe = addImports(context, fixer, needs);
          if (!probe) return null;
          const helper = [
            "// True when Node was started with this file, also on Windows and through symlinks.",
            `function ${name}() {`,
            "  try {",
            `    return import.meta.url === ${probe.locals.get("pathToFileURL")}(${probe.locals.get("realpathSync")}(process.argv[1])).href;`,
            "  } catch {",
            "    return false;",
            "  }",
            "}",
          ].join("\n");
          plan = addImports(context, fixer, needs, { append: helper });
          if (!plan) return null;
        }
        return [...plan.fixes, fixer.replaceText(replaceNode, `${negate ? "!" : ""}${name}()`)];
      };
    }

    return {
      BinaryExpression(node) {
        if (!COMPARISONS.has(node.operator)) return;
        const [urlSide, other] = isImportMetaUrl(node.left)
          ? [node.left, node.right]
          : isImportMetaUrl(node.right)
            ? [node.right, node.left]
            : [null, null];
        if (!urlSide || !isHandBuiltUrl(other)) return;
        context.report({
          node,
          messageId: "handBuilt",
          fix: isSimpleForm(other) ? fixTo(node.operator.startsWith("!"), node) : null,
        });
      },
      CallExpression(node) {
        // import.meta.url.endsWith(process.argv[1]) / .includes(...)
        const callee = node.callee;
        if (callee.type !== "MemberExpression" || !isImportMetaUrl(callee.object)) return;
        const method = propertyName(callee);
        if (method !== "endsWith" && method !== "includes") return;
        const arg = node.arguments[0];
        if (!arg || !containsNode(arg, isArgv1, keys)) return;
        context.report({
          node,
          messageId: "substring",
          fix: isArgv1(arg) && node.arguments.length === 1 ? fixTo(false, node) : null,
        });
      },
    };
  },
};

/** "a" + b + "c" → [a, b, c] */
function flattenConcat(node) {
  if (node.type === "BinaryExpression" && node.operator === "+") {
    return [...flattenConcat(node.left), ...flattenConcat(node.right)];
  }
  return [node];
}
