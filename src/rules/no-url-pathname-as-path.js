import { isImportMetaUrl, propertyName, staticString } from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow turning a file URL into a path with .pathname or by stripping `file://`",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-url-pathname-as-path.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      pathname:
        "On Windows .pathname of a file URL is '/C:/...', which is not a path, and on every OS it keeps %20 for spaces. Use fileURLToPath() instead.",
      strip:
        "Stripping `file://` from import.meta.url leaves '/C:/...' on Windows and %-escapes everywhere. Use fileURLToPath(import.meta.url) instead.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    function fixWith(urlText, replaceNode) {
      return (fixer) => {
        const builtin = useBuiltin(context, fixer, "url", "fileURLToPath");
        if (!builtin) return null;
        return [...builtin.fixes, fixer.replaceText(replaceNode, `${builtin.local}(${urlText})`)];
      };
    }

    return {
      MemberExpression(node) {
        if (propertyName(node) !== "pathname" || !isFileUrlOfModule(node.object)) return;
        if (isAssignmentTarget(node) || isOnlyTested(node, sourceCode)) return;
        // decodeURIComponent(url.pathname) is the same bug; replace the whole call.
        const parent = node.parent;
        const wrapped =
          parent.type === "CallExpression" &&
          parent.callee.type === "Identifier" &&
          (parent.callee.name === "decodeURIComponent" || parent.callee.name === "decodeURI") &&
          parent.arguments.length === 1 &&
          parent.arguments[0] === node;
        context.report({
          node,
          messageId: "pathname",
          fix: fixWith(sourceCode.getText(node.object), wrapped ? parent : node),
        });
      },
      CallExpression(node) {
        // import.meta.url.replace("file://", "") and friends
        const callee = node.callee;
        if (callee.type !== "MemberExpression" || !isImportMetaUrl(callee.object)) return;
        const method = propertyName(callee);
        let strips = false;
        if (method === "replace" || method === "replaceAll") {
          const [pattern, replacement] = node.arguments;
          const literal = staticString(pattern);
          const regex = pattern?.type === "Literal" && pattern.regex ? pattern.regex.pattern : null;
          strips =
            staticString(replacement) === "" &&
            ((literal !== null && /^file:\/\/\/?$/.test(literal)) ||
              (regex !== null && /^\^?file:(\\\/){2,3}$/.test(regex)));
        } else if (method === "slice" || method === "substring" || method === "substr") {
          const start = node.arguments[0];
          strips = node.arguments.length === 1 && start?.type === "Literal" && (start.value === 7 || start.value === 8);
        }
        if (!strips) return;
        context.report({ node, messageId: "strip", fix: fixWith(sourceCode.getText(callee.object), node) });
      },
    };
  },
};

/** `new URL(import.meta.url)` or `new URL(x, import.meta.url)` */
function isFileUrlOfModule(node) {
  if (node?.type !== "NewExpression") return false;
  const callee = node.callee;
  const isUrl =
    (callee.type === "Identifier" && callee.name === "URL") ||
    (callee.type === "MemberExpression" && propertyName(callee) === "URL");
  if (!isUrl) return false;
  const [first, base] = node.arguments;
  if (node.arguments.length === 1) return isImportMetaUrl(first);
  if (node.arguments.length === 2) {
    // new URL("https://example.com/x", import.meta.url) ignores the base.
    const relative = staticString(first);
    if (relative !== null && /^[a-z][a-z0-9+.-]*:/i.test(relative)) return false;
    return isImportMetaUrl(base);
  }
  return false;
}

/** `/\.ts$/.test(url.pathname)` and `url.pathname.endsWith(".ts")`: the end of it is the same on every system. */
function isOnlyTested(node, sourceCode) {
  const { parent } = node;
  if (parent.type === "CallExpression") {
    return (
      parent.arguments[0] === node &&
      (isEndPattern(parent.callee) || /\bextname$/.test(sourceCode.getText(parent.callee)))
    );
  }
  if (propertyName(parent) !== "endsWith" || parent.parent.type !== "CallExpression") return false;
  return parent.parent.callee === parent && !/[\\/]/.test(staticString(parent.parent.arguments[0]) ?? "/");
}

/** The `test` of a pattern such as `/\.[cm]?ts$/`, that only looks at the extension. */
function isEndPattern(callee) {
  if (propertyName(callee) !== "test") return false;
  const pattern = callee.object.regex?.pattern;
  return pattern !== undefined && pattern.endsWith("$") && !/^\^|\//.test(pattern);
}

function isAssignmentTarget(node) {
  const parent = node.parent;
  return parent.type === "AssignmentExpression" && parent.left === node;
}
