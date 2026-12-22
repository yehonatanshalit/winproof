import {
  childProcessFunction,
  containsNode,
  isInsidePlatformCheck,
  parameterCalls,
  resolveConst,
  staticString,
} from "../utils/ast.js";

const SPAWNERS = new Set(["spawn", "spawnSync", "execFile", "execFileSync"]);

// Installed as .cmd shims on Windows, so they are not executables there.
export const DEFAULT_SHIMS = ["npm", "npx", "pnpm", "pnpx", "yarn", "yarnpkg", "corepack"];

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow spawning npm, npx and other .cmd shims without a shell",
      recommended: true,
      url: "https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/no-spawn-shim-without-shell.md",
    },
    schema: [
      {
        type: "object",
        properties: {
          commands: { type: "array", items: { type: "string" }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      shim: "On Windows '{{command}}' is a .cmd shim, not an executable: {{fn}}() without a shell fails with ENOENT. Use the cross-spawn package (7.1.1 or later). A shell also finds it, but is only safe when no argument comes from outside.",
      bin: "On Windows the files in node_modules/.bin are .cmd shims next to a POSIX script, so {{fn}}() without a shell fails with ENOENT. Run the package's JavaScript entry with process.execPath, or use the cross-spawn package (7.1.1 or later).",
      batch:
        "Node refuses to {{fn}}() a .cmd or .bat file without a shell (EINVAL since Node 18.20.2 and 20.12.2). Use the cross-spawn package (7.1.1 or later). A shell also runs it, but is only safe when no argument comes from outside.",
    },
  },
  create(context) {
    const extra = context.options[0]?.commands ?? [];
    const shims = new Set([...DEFAULT_SHIMS, ...extra].map((c) => c.toLowerCase()));
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node) {
        const fn = childProcessFunction(node.callee, sourceCode);
        if (!fn || !SPAWNERS.has(fn)) return;
        const options = optionsArgument(node.arguments.slice(1));
        if (options === undefined) return;

        const command = resolveConst(node.arguments[0], sourceCode);
        const found = classify(command);
        if (found) {
          if (options && !lacksShell(options)) return;
          reportUnlessHandled(node, found, fn);
        } else if (command?.type === "Identifier") {
          // function run(cmd, args) { spawn(cmd, args) }  ...  run("npm", ["install"])
          checkWrapper(node, command, options, fn);
        }
      },
    };

    function reportUnlessHandled(node, found, fn) {
      // A .cmd name is meant for Windows, so it is wrong there also inside a platform check.
      if (found.kind !== "batch" && isInsidePlatformCheck(node, sourceCode)) return;
      if (hasShellFallback(node)) return;
      context.report({ node, messageId: found.kind, data: { command: found.command, fn } });
    }

    /** try { execFileSync("npm") } catch { execSync("npm") } works on Windows the second time. */
    function hasShellFallback(node) {
      let child = node;
      for (const ancestor of sourceCode.getAncestors(node).reverse()) {
        if (/Function/.test(ancestor.type)) return false;
        if (ancestor.type === "TryStatement" && ancestor.block === child && ancestor.handler) {
          return containsNode(
            ancestor.handler,
            (n) =>
              n.type === "CallExpression" && /^exec(?:Sync)?$/.test(childProcessFunction(n.callee, sourceCode) ?? ""),
            sourceCode.visitorKeys,
          );
        }
        child = ancestor;
      }
      return false;
    }

    function checkWrapper(spawnCall, command, options, fn) {
      const wrapper = parameterCalls(command, sourceCode);
      if (!wrapper || isInsidePlatformCheck(spawnCall, sourceCode) || hasShellFallback(spawnCall)) return;

      // `{ stdio: "inherit", ...options }` where options is another parameter: look at each call.
      let optionsIndex = -1;
      if (options) {
        const spreads = options.properties.filter((p) => p.type === "SpreadElement");
        const rest = { properties: options.properties.filter((p) => p.type !== "SpreadElement") };
        if (spreads.length > 1 || !lacksShell(rest)) return;
        if (spreads.length === 1) {
          const argument = spreads[0].argument;
          const passed = argument.type === "Identifier" ? parameterCalls(argument, sourceCode) : null;
          if (!passed) return;
          optionsIndex = passed.index;
        }
      }
      for (const call of wrapper.calls) {
        if (call.arguments.some((a) => a.type === "SpreadElement")) continue;
        const found = classify(resolveConst(call.arguments[wrapper.index], sourceCode));
        if (!found) continue;
        const passedOptions = optionsIndex === -1 ? null : call.arguments[optionsIndex];
        if (passedOptions && (passedOptions.type !== "ObjectExpression" || !lacksShell(passedOptions))) continue;
        reportUnlessHandled(call, found, fn);
      }
    }

    /** What is wrong with running this command: `{ kind: "shim" | "batch" | "bin", command }`, or null. */
    function classify(command) {
      if (!command) return null;
      // process.platform === "win32" ? "npm.cmd" : "npm" is the same bug on its Windows side.
      const strings = [];
      containsNode(
        command,
        (n) => {
          const value = n.type === "TemplateElement" ? n.value.cooked : n.type === "Literal" ? n.value : null;
          if (typeof value === "string") strings.push(value);
          return false;
        },
        sourceCode.visitorKeys,
      );
      const batch = strings.find((s) => /\.(cmd|bat)$/i.test(s));
      if (batch) return { kind: "batch", command: batch };
      if (strings.some((s) => /(^|[\\/])\.bin([\\/]|$)/.test(s))) return { kind: "bin", command: ".bin" };

      const choices = command.type === "ConditionalExpression" ? [command.consequent, command.alternate] : [command];
      for (const choice of choices) {
        const value = staticString(choice);
        if (value !== null && shims.has(value.split(/[\\/]/).pop().toLowerCase()))
          return { kind: "shim", command: value };
      }
      return null;
    }
  },
};

/**
 * The options object of spawn(cmd, args?, options?, callback?): an ObjectExpression,
 * null when there is none, or undefined when an argument we cannot read may hold one.
 */
function optionsArgument(rest) {
  const isFunction = (a) => a.type === "ArrowFunctionExpression" || a.type === "FunctionExpression";
  if (rest.some((a) => a.type === "SpreadElement")) return undefined;
  let [first, second] = rest;
  if (first && isFunction(first)) first = undefined;
  if (second && isFunction(second)) second = undefined;
  if (first?.type === "ObjectExpression") return first;
  if (first && first.type === "Identifier" && /opt|config|setting/i.test(first.name) && !second) return undefined;
  if (!second) return null;
  if (second.type === "ObjectExpression") return second;
  return undefined;
}

/** True if the options object definitely runs without a shell. */
function lacksShell(object) {
  for (const prop of object.properties) {
    if (prop.type === "SpreadElement") return false;
    const key = prop.key.type === "Identifier" && !prop.computed ? prop.key.name : staticString(prop.key);
    if (key === null) return false;
    if (key === "shell") {
      return prop.value.type === "Literal" && (prop.value.value === false || prop.value.value === null);
    }
  }
  return true;
}
