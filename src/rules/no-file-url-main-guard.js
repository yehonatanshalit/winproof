import {
  containsNode,
  isArgv1 as isExactArgv1,
  isImportMetaUrl,
  moduleFunction,
  propertyName,
  resolveConst,
  staticString,
} from "../utils/ast.js";
import { addImports, isNameTaken } from "../utils/imports.js";

const COMPARISONS = new Set(["===", "==", "!==", "!="]);
const HELPER_NAMES = ["isMainModule", "isEntryModule", "isMainScript"];
const FS = new Set(["fs", "node:fs"]);
const URL_MODULE = new Set(["url", "node:url"]);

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

    /** process.argv[1], also behind `const entry = process.argv[1]`. */
    const isArgv1 = (node) => isExactArgv1(resolveConst(node, sourceCode));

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

    /** The name of a helper this rule added earlier in the file, if it means the same thing at `place`. */
    function existingHelper(place) {
      const helper = sourceCode.ast.body.find(isHelper);
      if (!helper) return null;
      const { name } = helper.id;
      let scope = sourceCode.getScope(place);
      while (scope && !scope.set.has(name)) scope = scope.upper;
      const defs = scope?.set.get(name).defs ?? [];
      return defs.length === 1 && defs[0].node === helper ? name : null;
    }

    /** Exactly the function that fixTo() writes. A function that only mentions the same things does something else. */
    function isHelper(node) {
      if (node.type !== "FunctionDeclaration" || !node.id || node.async || node.generator || node.params.length > 0) {
        return false;
      }
      const [attempt, ...others] = node.body.body;
      if (others.length > 0 || attempt?.type !== "TryStatement" || attempt.finalizer) return false;
      const result = onlyReturn(attempt.block);
      const failure = onlyReturn(attempt.handler.body);
      if (failure?.type !== "Literal" || failure.value !== false) return false;
      if (result?.type !== "BinaryExpression" || result.operator !== "===" || !isImportMetaUrl(result.left))
        return false;
      const url = propertyName(result.right) === "href" ? result.right.object : null;
      if (url?.type !== "CallExpression" || moduleFunction(url.callee, URL_MODULE, sourceCode) !== "pathToFileURL") {
        return false;
      }
      const real = url.arguments[0];
      return (
        real?.type === "CallExpression" &&
        moduleFunction(real.callee, FS, sourceCode) === "realpathSync" &&
        isExactArgv1(real.arguments[0])
      );
    }

    function fixTo(negate, replaceNode) {
      return (fixer) => {
        let name = existingHelper(replaceNode);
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
        const url = other && resolveConst(other, sourceCode);
        if (!urlSide || !isHandBuiltUrl(url)) return;
        context.report({
          node,
          messageId: "handBuilt",
          fix: isSimpleForm(url) ? fixTo(node.operator.startsWith("!"), node) : null,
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

/** The value of `{ return value; }`, or null for any other block. */
function onlyReturn(block) {
  const [first, ...others] = block.body;
  return others.length === 0 && first?.type === "ReturnStatement" ? first.argument : null;
}

/** "a" + b + "c" → [a, b, c] */
function flattenConcat(node) {
  if (node.type === "BinaryExpression" && node.operator === "+") {
    return [...flattenConcat(node.left), ...flattenConcat(node.right)];
  }
  return [node];
}
