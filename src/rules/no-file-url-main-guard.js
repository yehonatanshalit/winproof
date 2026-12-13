import { containsNode, isArgv1, isImportMetaUrl, propertyName, staticString } from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

const COMPARISONS = new Set(["===", "==", "!==", "!="]);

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
        "This main-module check is never true on Windows (and for paths with spaces or '#'): `file://` + a path is not a file URL. Compare with pathToFileURL(process.argv[1]).href, or use import.meta.main on Node 24.2+.",
      substring:
        "import.meta.url is a URL and process.argv[1] is a path; on Windows they never match. Compare with pathToFileURL(process.argv[1]).href, or use import.meta.main on Node 24.2+.",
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

    function fixTo(operator, urlNode, replaceNode) {
      return (fixer) => {
        const builtin = useBuiltin(context, fixer, "url", "pathToFileURL");
        if (!builtin) return null;
        const url = sourceCode.getText(urlNode);
        let text = `${url} ${operator} ${builtin.local}(process.argv[1] ?? "").href`;
        if (replaceNode.type !== "BinaryExpression" && !comparisonFitsIn(replaceNode)) text = `(${text})`;
        return [...builtin.fixes, fixer.replaceText(replaceNode, text)];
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
          fix: isSimpleForm(other) ? fixTo(node.operator, urlSide, node) : null,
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
          fix: isArgv1(arg) && node.arguments.length === 1 ? fixTo("===", callee.object, node) : null,
        });
      },
    };
  },
};

/** True if a call in this position can become an `a === b` comparison without parentheses. */
function comparisonFitsIn(node) {
  const parent = node.parent;
  switch (parent?.type) {
    case "IfStatement":
    case "WhileStatement":
    case "DoWhileStatement":
    case "ConditionalExpression":
      return parent.test === node;
    case "VariableDeclarator":
      return parent.init === node;
    case "ReturnStatement":
    case "ExpressionStatement":
      return true;
    case "LogicalExpression":
      return true;
    default:
      return false;
  }
}

/** "a" + b + "c" → [a, b, c] */
function flattenConcat(node) {
  if (node.type === "BinaryExpression" && node.operator === "+") {
    return [...flattenConcat(node.left), ...flattenConcat(node.right)];
  }
  return [node];
}
