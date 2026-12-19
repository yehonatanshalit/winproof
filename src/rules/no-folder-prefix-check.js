import {
  containsNode,
  enclosingFunction,
  isNativePath,
  pathFunction,
  propertyName,
  resolveConst,
} from "../utils/ast.js";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow startsWith(folder) as the check that a path is inside a folder",
      recommended: true,
      security: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-folder-prefix-check.md",
    },
    schema: [],
    messages: {
      prefix:
        "'{{folder}}' has no separator at its end, so a folder next to it passes as well: 'public-backup' starts with 'public'. Add path.sep to it, or check path.relative() for '..' and path.isAbsolute().",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      // if (!file.startsWith(root)) throw ..., where file = path.join(root, input)
      UnaryExpression(node) {
        const call = node.argument;
        if (node.operator !== "!" || call.type !== "CallExpression" || propertyName(call.callee) !== "startsWith")
          return;
        if (call.arguments.length !== 1) return;
        const folder = call.arguments[0];
        const joined = joinedPath(call.callee.object);
        if (!joined || !isFolderOf(folder, joined) || hasSeparator(folder) || !isRefused(node)) return;
        // Also checked in another way: path.relative(), or the character after the folder.
        const around = enclosingFunction(node, sourceCode);
        if (around !== sourceCode.ast && /\brelative\s*\(|\bsep\b/.test(sourceCode.getText(around))) return;
        context.report({ node: call, messageId: "prefix", data: { folder: sourceCode.getText(folder) } });
      },
    };

    /** The path.join(root, input) or path.resolve(root, input) behind a value, also inside path.normalize(). */
    function joinedPath(node) {
      for (let depth = 0; depth < 4; depth++) {
        node = resolveConst(node, sourceCode);
        const fn = pathFunction(node, sourceCode);
        if ((fn === "join" || fn === "resolve") && node.arguments.length > 1) return node;
        if (!/^(?:normalize|resolve|realpathSync|realpath)$/.test(fn ?? propertyName(node.callee) ?? "")) return null;
        node = node.arguments[0];
        if (!node) return null;
      }
      return null;
    }

    /** `folder` is what the path was joined to, or the same thing through normalize() or resolve(). */
    function isFolderOf(folder, joined) {
      const root = joined.arguments[0];
      const names = (node) => {
        const found = new Set([sourceCode.getText(node)]);
        containsNode(
          resolveConst(node, sourceCode),
          (n) => {
            if (n.type === "Identifier" || n.type === "MemberExpression") found.add(sourceCode.getText(n));
            return false;
          },
          sourceCode.visitorKeys,
        );
        for (const name of ["path", "resolve", "normalize", "join", "process", "cwd"]) found.delete(name);
        return found;
      };
      const wanted = names(root);
      return [...names(folder)].some((name) => wanted.has(name));
    }

    /** True also when it cannot be seen: withSeparator(root), or a name such as rootWithSep or prefix. */
    function hasSeparator(node) {
      const value = resolveConst(node, sourceCode);
      if (/sep|slash|prefix|safeBase/i.test(sourceCode.getText(node))) return true;
      if (value.type === "Identifier" || value.type === "MemberExpression") return false;
      if (!isNativePath(value, sourceCode)) return true;
      // path.join() keeps a '/' at the end of its last argument.
      const last = value.arguments?.at(-1);
      return Boolean(last) && /(?:\/["'`]|\bsep)$/.test(sourceCode.getText(last));
    }

    function isRefused(node) {
      let child = node;
      for (let parent = node.parent; parent; child = parent, parent = parent.parent) {
        if (parent.type === "IfStatement") {
          if (parent.test !== child) return false;
          const last = parent.consequent.type === "BlockStatement" ? parent.consequent.body.at(-1) : parent.consequent;
          return (
            last?.type === "ThrowStatement" || last?.type === "ReturnStatement" || last?.type === "ContinueStatement"
          );
        }
        if (parent.type !== "LogicalExpression") return false;
      }
      return false;
    }
  },
};
