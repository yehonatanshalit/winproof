import { fsFunction, pathFunction, propertyName, resolveConst, staticString } from "../utils/ast.js";

const SAMPLE = "2026-01-31T09:05:07.123Z";
const CREATES = /^(write|append|create|mkdir|open|copy|cp|rename|output|ensure)/;
const FILE_EXTENSION = /\.[a-z][a-z0-9]{1,4}(\.gz)?$/i;

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow toISOString() in a file name while it still has its colons",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-colon-in-filename.md",
    },
    schema: [],
    messages: {
      colon:
        'toISOString() contains \':\', which Windows does not allow in file names: creating this file fails with ENOENT or EINVAL. Replace the colons, for example with .replaceAll(":", "-").',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;
    const reported = new Set();

    /** The toISOString() call whose colons reach `node`, or null. */
    function rawTimestamp(node) {
      node = resolveConst(node, sourceCode);
      if (!node) return null;
      if (node.type === "TemplateLiteral") return first(node.expressions, rawTimestamp);
      if (node.type === "BinaryExpression" && node.operator === "+") {
        return rawTimestamp(node.left) ?? rawTimestamp(node.right);
      }
      const result = evaluate(node);
      return result && typeof result.value === "string" && result.value.includes(":") ? result.origin : null;
    }

    /** Runs string methods with literal arguments on a sample timestamp, so `.slice(0, 10)` counts as safe. */
    function evaluate(node) {
      node = resolveConst(node, sourceCode);
      if (node?.type === "MemberExpression" && node.computed && node.property.type === "Literal") {
        const object = evaluate(node.object);
        return object && Array.isArray(object.value)
          ? { value: object.value[node.property.value], origin: object.origin }
          : null;
      }
      if (node?.type !== "CallExpression" || node.callee.type !== "MemberExpression") return null;
      const method = propertyName(node.callee);
      if (method === "toISOString" && node.arguments.length === 0) return { value: SAMPLE, origin: node };
      const object = evaluate(node.callee.object);
      if (!object || typeof object.value !== "string") return null;
      if (!["replace", "replaceAll", "slice", "substring", "split", "trim", "toLowerCase"].includes(method))
        return null;
      const args = node.arguments.map(literalValue);
      if (args.includes(undefined)) return null;
      try {
        return { value: object.value[method](...args), origin: object.origin };
      } catch {
        return null;
      }
    }

    function check(node) {
      const origin = rawTimestamp(node);
      if (!origin || reported.has(origin)) return;
      reported.add(origin);
      context.report({ node: origin, messageId: "colon" });
    }

    return {
      CallExpression(node) {
        const pathFn = pathFunction(node, sourceCode);
        if (pathFn === "join" || pathFn === "resolve") return node.arguments.forEach(check);
        const fsFn = fsFunction(node, sourceCode);
        if (fsFn && CREATES.test(fsFn) && node.arguments[0]) {
          check(node.arguments[0]);
          if (/^(copy|cp|rename)/.test(fsFn) && node.arguments[1]) check(node.arguments[1]);
        }
      },
      // `backup-${date.toISOString()}.json` is a file name wherever it goes.
      TemplateLiteral(node) {
        // link.download = `...`: a browser replaces the colons itself.
        if (node.parent.type === "AssignmentExpression" && propertyName(node.parent.left) === "download") return;
        const tail = node.quasis[node.quasis.length - 1].value.cooked;
        if (node.expressions.length > 0 && FILE_EXTENSION.test(tail) && !/\s/.test(tail)) check(node);
      },
    };
  },
};

function literalValue(node) {
  if (node.type === "Literal") return node.regex ? new RegExp(node.regex.pattern, node.regex.flags) : node.value;
  if (node.type === "UnaryExpression" && node.operator === "-" && node.argument.type === "Literal") {
    return -node.argument.value;
  }
  return staticString(node) ?? undefined;
}

function first(list, fn) {
  for (const item of list) {
    const found = fn(item);
    if (found) return found;
  }
  return null;
}
