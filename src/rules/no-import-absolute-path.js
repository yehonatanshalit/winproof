import { builtinModules } from "node:module";
import { isNativePath, pathFunction, propertyName, resolveConst, staticString } from "../utils/ast.js";
import { useBuiltin } from "../utils/imports.js";

const BUILTINS = new Set(builtinModules);

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow import() of a file path that is not turned into a file URL",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-import-absolute-path.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      path: "import() takes a URL. On Windows this path starts with a drive letter, so it throws ERR_UNSUPPORTED_ESM_URL_SCHEME. Use import(pathToFileURL(path).href).",
      separator:
        "On Windows this path is joined with '\\', which import() does not accept in the name of a package. Write the name with '/', or use pathToFileURL(path).href for a file.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      ImportExpression(node) {
        const source = node.source;
        const value = resolveConst(source, sourceCode);

        // import(path.join(dir, name)), import(file) with `const file = path.resolve(...)`
        if (isPath(value)) {
          // path.join("pkg", "plugin.js") may name a file in a package: a file URL would mean something else.
          if (isRelativeJoin(value)) context.report({ node: source, messageId: "separator" });
          else context.report({ node: source, messageId: "path", fix: toUrl(source) });
          return;
        }
        // import(`${file}?t=${Date.now()}`), import(dir + "/" + name)
        const head = firstPart(value);
        if (head === value || !isPath(head)) return;
        if (isRelativeJoin(resolveConst(head, sourceCode))) {
          context.report({ node: source, messageId: "separator" });
          return;
        }
        const target = pathWithoutQuery(value);
        // When the text is in a constant, `source` is only its name, and the constant may have other uses.
        const isWhole = target === value;
        context.report({
          node: source,
          messageId: "path",
          fix: target && (isWhole || value === source) ? toUrl(isWhole ? source : target) : null,
        });
      },
    };

    function toUrl(target) {
      return (fixer) => {
        const builtin = useBuiltin(context, fixer, "url", "pathToFileURL");
        if (!builtin) return null;
        return [...builtin.fixes, fixer.replaceText(target, `${builtin.local}(${sourceCode.getText(target)}).href`)];
      };
    }

    function isPath(node) {
      if (!isNativePath(node, sourceCode)) return false;
      node = resolveConst(node, sourceCode);
      // path.relative() never gives an absolute path on the same drive; importing it fails everywhere or nowhere.
      if (pathFunction(node, sourceCode) === "relative") return false;
      // require.resolve("fs") is "fs".
      const isResolve = node.type === "CallExpression" && propertyName(node.callee) === "resolve";
      const name = isResolve && node.callee.object.name === "require" ? staticString(node.arguments[0]) : null;
      return name === null || !(BUILTINS.has(name) || name.startsWith("node:"));
    }

    /** path.join("pkg", "x.js"): the first part is known, and does not make the path absolute. */
    function isRelativeJoin(node) {
      if (!["join", "normalize", "dirname"].includes(pathFunction(node, sourceCode))) return false;
      const first = resolveConst(node.arguments[0], sourceCode);
      const text = staticString(first);
      return text === null ? isRelativeJoin(first) : !/^(?:[\\/]|[a-z]:)/i.test(text);
    }

    /**
     * The part of `node` that is the path: all of it, or what comes before "?v=1" or "#x", which has to stay
     * outside the URL because pathToFileURL() makes "%3F" of "?". Null when it is not clear where the path ends.
     */
    function pathWithoutQuery(node) {
      if (node.type === "TemplateLiteral") {
        const texts = node.quasis.map((q) => q.value.cooked);
        const [, second] = node.expressions;
        if (/^[?#]/.test(texts[1])) return node.expressions[0];
        // `${file}${query}`
        if (texts[1] === "" && second) return startsQuery(second) ? node.expressions[0] : null;
        const isQuery = (value, i) => texts[i] === "" && i > 0 && startsQuery(value);
        return hasQuery(node) || node.expressions.some(isQuery) ? null : node;
      }
      let target = node;
      for (let sum = node; isSum(sum); sum = sum.left) {
        const starts = startsQuery(sum.right);
        if (starts) target = sum.left;
        // path.resolve(file) + suffix: an extension, or a query?
        else if (starts === null && !isSum(sum.left)) return null;
      }
      return hasQuery(target) ? null : target;
    }

    /** True if the text starts a query or a fragment, null if its start is not known. */
    function startsQuery(node) {
      node = firstPart(resolveConst(node, sourceCode));
      const text = node.type === "TemplateLiteral" ? node.quasis[0].value.cooked : staticString(node);
      return text ? /^[?#]/.test(text) : null;
    }

    function hasQuery(node) {
      if (isSum(node)) return hasQuery(node.left) || hasQuery(node.right);
      node = resolveConst(node, sourceCode);
      if (node.type === "TemplateLiteral") return node.quasis.some((q) => /[?#]/.test(q.value.cooked));
      return isSum(node) ? hasQuery(node) : /[?#]/.test(staticString(node) ?? "");
    }
  },
};

/** `dir` of `${dir}/x.js` and of dir + "/x.js". A template that starts with text, and any other node, is itself. */
function firstPart(node) {
  while (isSum(node)) node = node.left;
  const startsWithValue = node.type === "TemplateLiteral" && node.quasis[0].value.cooked === "";
  return startsWithValue && node.expressions.length > 0 ? node.expressions[0] : node;
}

function isSum(node) {
  return node.type === "BinaryExpression" && node.operator === "+";
}
