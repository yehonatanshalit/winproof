import {
  fsFunction,
  isInsidePlatformCheck,
  pathFunction,
  propertyName,
  resolveConst,
  staticString,
} from "../utils/ast.js";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow hard-coded /tmp paths and Unix socket files",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-posix-only-path.md",
    },
    schema: [],
    messages: {
      tmp: "On Windows '/tmp' is C:\\tmp, which usually does not exist. Use path.join(os.tmpdir(), ...).",
      socket:
        'Windows cannot listen on a socket file (EACCES). Use a named pipe there: process.platform === "win32" ? "\\\\\\\\.\\\\pipe\\\\name" : socketPath.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const first = node.arguments[0];
        if (!first || isInsidePlatformCheck(node, sourceCode)) return;

        // join("/tmp", `app-${process.getuid()}`): only POSIX systems have user numbers.
        if (/\bgete?uid\b/.test(sourceCode.getText(node))) return;

        const isPathJoin = ["join", "resolve"].includes(pathFunction(node, sourceCode));
        if (isPathJoin || fsFunction(node, sourceCode)) {
          const value = resolveConst(first, sourceCode);
          const start = value.type === "TemplateLiteral" ? value.quasis[0].value.cooked : staticString(value);
          if (start !== null && /^\/tmp(\/|$)/.test(start) && !isInsidePlatformCheck(value, sourceCode)) {
            context.report({ node: first, messageId: "tmp" });
          }
          return;
        }
        // server.listen(socketPath)
        if (propertyName(node.callee) === "listen") {
          const value = resolveConst(first, sourceCode);
          if (isSocketFile(value) && !isInsidePlatformCheck(value, sourceCode)) {
            context.report({ node: first, messageId: "socket" });
          }
        }
      },
    };

    function isSocketFile(node) {
      const text = staticString(node);
      if (text !== null) return /\.sock(et)?$/.test(text);
      if (node.type === "TemplateLiteral") return /\.sock(et)?$/.test(node.quasis[node.quasis.length - 1].value.cooked);
      if (["join", "resolve"].includes(pathFunction(node, sourceCode))) {
        const last = node.arguments[node.arguments.length - 1];
        return Boolean(last) && isSocketFile(resolveConst(last, sourceCode));
      }
      return false;
    }
  },
};
