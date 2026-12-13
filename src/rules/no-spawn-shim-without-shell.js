import { childProcessFunction, staticString } from "../utils/ast.js";

const SPAWNERS = new Set(["spawn", "spawnSync", "execFile", "execFileSync"]);

// Installed as .cmd shims on Windows, so they are not executables there.
const DEFAULT_SHIMS = ["npm", "npx", "pnpm", "pnpx", "yarn", "yarnpkg", "corepack"];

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
      shim: "On Windows '{{command}}' is a .cmd shim, not an executable: {{fn}}() without a shell fails with ENOENT. Use the cross-spawn package, or pass shell: process.platform === \"win32\" and quote the arguments yourself.",
      batch:
        "Node refuses to {{fn}}() a .cmd or .bat file without a shell (EINVAL since Node 18.20.2 and 20.12.2). Use the cross-spawn package, or pass shell: true and quote the arguments yourself.",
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
        // process.platform === "win32" ? "npm.cmd" : "npm" is the same bug on its Windows side.
        const candidates = commandCandidates(node.arguments[0]);
        let command = null;
        let isBatch = false;
        for (const candidate of candidates) {
          const base = candidate.split(/[\\/]/).pop().toLowerCase();
          if (/\.(cmd|bat)$/.test(base)) {
            command = candidate;
            isBatch = true;
            break;
          }
          if (shims.has(base)) command = candidate;
        }
        if (command === null) return;

        const options = optionsArgument(node.arguments.slice(1));
        if (options === undefined) return;
        if (options && !lacksShell(options)) return;

        context.report({ node, messageId: isBatch ? "batch" : "shim", data: { command, fn } });
      },
    };
  },
};

function commandCandidates(node) {
  if (node?.type === "ConditionalExpression") {
    return [node.consequent, node.alternate].map(staticString).filter((v) => v !== null);
  }
  const value = staticString(node);
  return value === null ? [] : [value];
}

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
