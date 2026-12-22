/** Small AST predicates shared by the rules. */

/** @param {any} node */
export function isImportMetaUrl(node) {
  return (
    node?.type === "MemberExpression" &&
    !node.computed &&
    node.object.type === "MetaProperty" &&
    node.object.meta.name === "import" &&
    node.object.property.name === "meta" &&
    node.property.type === "Identifier" &&
    node.property.name === "url"
  );
}

/** `process.<name>` with a plain or string-literal key. */
export function isProcessMember(node, name) {
  return (
    node?.type === "MemberExpression" &&
    node.object.type === "Identifier" &&
    node.object.name === "process" &&
    propertyName(node) === name
  );
}

/** `process.argv[1]` */
export function isArgv1(node) {
  return (
    node?.type === "MemberExpression" &&
    node.computed &&
    node.property.type === "Literal" &&
    node.property.value === 1 &&
    isProcessMember(node.object, "argv")
  );
}

/** The static name of a member's property, or null. */
export function propertyName(node) {
  if (node?.type !== "MemberExpression") return null;
  if (!node.computed && node.property.type === "Identifier") return node.property.name;
  if (node.computed && node.property.type === "Literal" && typeof node.property.value === "string") {
    return node.property.value;
  }
  return null;
}

/** The value of a string literal or of a template literal without expressions, or null. */
export function staticString(node) {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }
  return null;
}

/** True if `predicate` holds for `node` or any node below it. */
export function containsNode(node, predicate, visitorKeys) {
  if (!node || typeof node.type !== "string") return false;
  if (predicate(node)) return true;
  for (const key of visitorKeys[node.type] ?? []) {
    const child = node[key];
    if (Array.isArray(child)) {
      if (child.some((c) => containsNode(c, predicate, visitorKeys))) return true;
    } else if (containsNode(child, predicate, visitorKeys)) {
      return true;
    }
  }
  return false;
}

const CHILD_PROCESS = new Set(["child_process", "node:child_process"]);
const PATH = new Set(["path", "node:path"]);
const FS = new Set(["fs", "node:fs", "fs/promises", "node:fs/promises", "fs-extra", "graceful-fs"]);

/**
 * The export of one of `modules` that a callee refers to (`spawn`, `execFile`...), or null.
 * Handles `import { spawn } from "node:child_process"`, `import cp from ...`,
 * `import * as cp from ...` and the same shapes through `require`.
 */
export function moduleFunction(callee, modules, sourceCode) {
  // (0, child_process_1.spawn)(...): what TypeScript makes of a named import.
  if (callee.type === "SequenceExpression") callee = callee.expressions.at(-1);
  if (callee.type === "Identifier") {
    const binding = resolveBinding(callee, sourceCode);
    if (binding?.module && modules.has(binding.module) && binding.imported) return binding.imported;
    return null;
  }
  if (callee.type === "MemberExpression") {
    const name = propertyName(callee);
    // path_1.default.join(...), also made by TypeScript.
    const object = propertyName(callee.object) === "default" ? callee.object.object : callee.object;
    if (!name || object.type !== "Identifier") return null;
    const binding = resolveBinding(object, sourceCode);
    if (binding?.module && modules.has(binding.module) && (binding.whole || binding.imported === "promises")) {
      return name;
    }
  }
  return null;
}

export function childProcessFunction(callee, sourceCode) {
  return moduleFunction(callee, CHILD_PROCESS, sourceCode);
}

/** `path.join(...)` → "join", for a call to any function of node:path. */
export function pathFunction(node, sourceCode) {
  return node?.type === "CallExpression" ? moduleFunction(node.callee, PATH, sourceCode) : null;
}

/** `fs.writeFile(...)` and `fs.promises.writeFile(...)` → "writeFile". */
export function fsFunction(node, sourceCode) {
  if (node?.type !== "CallExpression") return null;
  const callee = node.callee;
  if (callee.type === "MemberExpression" && propertyName(callee.object) === "promises") {
    return moduleFunction(callee.object, FS, sourceCode) ? propertyName(callee) : null;
  }
  return moduleFunction(callee, FS, sourceCode);
}

/** Follows `const x = <expression>` so that a rule sees the expression behind a name. */
export function resolveConst(node, sourceCode, depth = 4) {
  while (node && depth-- > 0) {
    if (node.type === "AwaitExpression" || node.type === "TSAsExpression" || node.type === "TSNonNullExpression") {
      node = node.argument ?? node.expression;
      continue;
    }
    if (node.type !== "Identifier") return node;
    const variable = findVariable(node, sourceCode);
    const def = variable?.defs.length === 1 ? variable.defs[0] : null;
    if (def?.type !== "Variable" || def.parent.kind !== "const") return node;
    if (def.node.id.type !== "Identifier" || !def.node.init) return node;
    node = def.node.init;
  }
  return node;
}

export function findVariable(identifier, sourceCode) {
  let scope = sourceCode.getScope(identifier);
  while (scope) {
    const variable = scope.set.get(identifier.name);
    if (variable) return variable;
    scope = scope.upper;
  }
  return null;
}

/**
 * When `identifier` is a parameter of a named local function: `{ index, calls }` with the parameter's
 * position and every direct call of that function in the file. `escapes` is true when the function is also
 * used in another way (exported, passed on), so there may be more calls. Otherwise null.
 */
export function parameterCalls(identifier, sourceCode) {
  const def = findVariable(identifier, sourceCode)?.defs[0];
  if (def?.type !== "Parameter") return null;
  const fn = def.node;
  const index = fn.params.findIndex((p) => (p.type === "AssignmentPattern" ? p.left : p) === def.name);
  const id = fn.id ?? (fn.parent?.type === "VariableDeclarator" ? fn.parent.id : null);
  if (index === -1 || id?.type !== "Identifier") return null;
  const uses = (findVariable(id, sourceCode)?.references ?? []).map((r) => r.identifier).filter((used) => used !== id);
  const calls = uses.filter((used) => used.parent?.type === "CallExpression" && used.parent.callee === used);
  return {
    index,
    calls: calls.map((used) => used.parent),
    escapes: calls.length < uses.length || isExportedDeclaration(id),
  };
}

/** An expression that gives a native path: path.join(), process.cwd(), __dirname, fileURLToPath()... */
export function isNativePath(node, sourceCode) {
  node = resolveConst(node, sourceCode);
  if (!node) return false;
  if (node.type === "Identifier") return node.name === "__dirname" || node.name === "__filename";
  if (node.type === "MemberExpression") {
    const name = propertyName(node);
    return (name === "dirname" || name === "filename") && node.object.type === "MetaProperty";
  }
  if (node.type !== "CallExpression") return false;
  const fn = pathFunction(node, sourceCode);
  if (fn) return ["join", "resolve", "relative", "normalize", "dirname"].includes(fn);
  const callee = node.callee;
  if (callee.type === "Identifier" && callee.name === "fileURLToPath") return true;
  if (callee.type === "MemberExpression") {
    const name = propertyName(callee);
    if (name === "cwd" && callee.object.type === "Identifier" && callee.object.name === "process") return true;
    if (name === "fileURLToPath") return true;
    if (name === "resolve" && callee.object.type === "Identifier" && callee.object.name === "require") return true;
  }
  return false;
}

/** Where an identifier comes from: `{ module, imported }` for a named import, `{ module, whole: true }` for a namespace/default. */
function resolveBinding(identifier, sourceCode) {
  const def = findVariable(identifier, sourceCode)?.defs[0];
  if (!def) return null;
  if (def.type === "ImportBinding") {
    const decl = def.parent;
    // TypeScript `import x = require("m")` has no `source`.
    if (decl?.type !== "ImportDeclaration") return null;
    const module = decl.source.value;
    if (def.node.type === "ImportSpecifier") {
      const imported = def.node.imported.type === "Identifier" ? def.node.imported.name : def.node.imported.value;
      return { module, imported };
    }
    return { module, whole: true };
  }
  if (def.type === "Variable" && def.node.init) {
    const promisified = promisifiedFunction(def.node.init);
    if (promisified) {
      const imported = promisified.type === "Identifier" ? null : propertyName(promisified);
      const binding = resolveBinding(imported ? promisified.object : promisified, sourceCode);
      return imported && binding?.whole ? { module: binding.module, imported } : binding;
    }
    const init = unwrapRequire(withoutInterop(def.node.init));
    if (!init) return null;
    const { module, member } = init;
    if (def.node.id.type === "Identifier") {
      return member ? { module, imported: member } : { module, whole: true };
    }
    if (def.node.id.type === "ObjectPattern" && !member) {
      for (const prop of def.node.id.properties) {
        if (prop.type === "Property" && prop.value.type === "Identifier" && prop.value.name === identifier.name) {
          const key = prop.key.type === "Identifier" ? prop.key.name : prop.key.value;
          return { module, imported: key };
        }
      }
    }
  }
  return null;
}

/** `promisify(execFile)` and `util.promisify(cp.execFile)` → the function that is wrapped. */
function promisifiedFunction(node) {
  if (node.type !== "CallExpression" || node.arguments.length === 0) return null;
  const callee = node.callee.type === "SequenceExpression" ? node.callee.expressions.at(-1) : node.callee;
  const name = callee.type === "Identifier" ? callee.name : propertyName(callee);
  const argument = node.arguments[0];
  const isSimple =
    argument.type === "Identifier" || (propertyName(argument) !== null && argument.object.type === "Identifier");
  return name === "promisify" && isSimple ? argument : null;
}

/** `__importDefault(require("m"))` and `__toESM(require("m"), 1)` → `require("m")`. */
function withoutInterop(node) {
  const isHelper =
    node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    /^_{1,2}(?:import(?:Default|Star)|toESM|interopRequire\w+)$/.test(node.callee.name);
  return isHelper && node.arguments.length > 0 ? node.arguments[0] : node;
}

/** `require("m")` or `require("m").x` → `{ module, member }`. */
function unwrapRequire(node) {
  let member = null;
  if (node.type === "MemberExpression") {
    member = propertyName(node);
    node = node.object;
  }
  if (
    node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    node.callee.name === "require" &&
    node.arguments.length === 1
  ) {
    const module = staticString(node.arguments[0]);
    if (module) return { module, member };
  }
  return null;
}

const PLATFORM_TEST = /process\.platform|\bplatform\b|win32|is_?(win(dows|32)?|mac(os)?|darwin|linux|posix|unix)\b/i;
const PLATFORM_NAME = /win(?:dows|32)|darwin|macos|linux|posix|unix/i;
// "mac" only counts as a word of its own: openOnMac and mac_open, but not machineInfo or createHmac.
const MAC_WORD = /(?:^|[^A-Za-z])(?:[mM]ac(?![a-z])|MAC(?![A-Za-z]))|[a-z]Mac(?![a-z])/;

/** True for `process.platform === "win32"`, and for `windows` when `const windows = process.platform === "win32"`. */
export function mentionsPlatform(node, sourceCode) {
  return (
    PLATFORM_TEST.test(sourceCode.getText(node)) ||
    containsNode(
      node,
      (n) =>
        n.type === "Identifier" && PLATFORM_TEST.test(sourceCode.getText(resolveConst(n, sourceCode)).slice(0, 200)),
      sourceCode.visitorKeys,
    )
  );
}

/** True for code in the branch that other systems take: `else` of `if (process.platform === "win32")`. */
export function isInOtherPlatformBranch(node, sourceCode) {
  let child = node;
  for (const ancestor of sourceCode.getAncestors(node).reverse()) {
    if (
      (ancestor.type === "IfStatement" || ancestor.type === "ConditionalExpression") &&
      ancestor.test !== child &&
      mentionsPlatform(ancestor.test, sourceCode)
    ) {
      const test = sourceCode.getText(resolveConst(ancestor.test, sourceCode));
      const isNegated = /!==?|^!/.test(test);
      const namesOther = /darwin|linux|mac|posix|unix/i.test(test) && !/win32|windows/i.test(test);
      if ((ancestor.alternate === child) !== (isNegated || namesOther)) return true;
    }
    child = ancestor;
  }
  return false;
}

/** The closest function around `node`, or the whole program. */
export function enclosingFunction(node, sourceCode) {
  return (
    sourceCode
      .getAncestors(node)
      .reverse()
      .find((a) => /Function/.test(a.type)) ?? sourceCode.ast
  );
}

/**
 * True if the text of an expression is not known from this file, so it may hold spaces, quotes or anything
 * else. Follows constants, and the parameters of functions that are only called in this file.
 */
export function isDynamic(node, sourceCode, depth = 6) {
  if (!node || depth === 0) return true;
  const dynamic = (n) => isDynamic(n, sourceCode, depth - 1);
  node = resolveConst(node, sourceCode);
  switch (node.type) {
    case "Literal":
    case "ObjectExpression":
    case "UnaryExpression":
      return false;
    case "TemplateLiteral":
      return node.expressions.some(dynamic);
    case "ArrayExpression":
      return node.elements.some((e) => e && dynamic(e.type === "SpreadElement" ? e.argument : e));
    case "ConditionalExpression":
      return dynamic(node.consequent) || dynamic(node.alternate);
    case "LogicalExpression":
    case "BinaryExpression":
      return /^[-*/%<>=!]/.test(node.operator) ? false : dynamic(node.left) || dynamic(node.right);
    case "CallExpression": {
      const name = propertyName(node.callee);
      if (name === "concat" || name === "filter" || name === "slice" || name === "flat" || name === "split") {
        return dynamic(node.callee.object) || (name === "concat" && node.arguments.some(dynamic));
      }
      return !(node.callee.type === "Identifier" && /^(?:Number|parseInt|parseFloat|Boolean)$/.test(node.callee.name));
    }
    case "Identifier": {
      if (node.name === "undefined") return false;
      const parameter = parameterCalls(node, sourceCode);
      if (!parameter || parameter.calls.length === 0 || parameter.escapes) return true;
      return parameter.calls.some((call) => {
        const argument = call.arguments[parameter.index];
        if (call.arguments.slice(0, parameter.index + 1).some((a) => a.type === "SpreadElement")) return true;
        return argument !== undefined && dynamic(argument);
      });
    }
    default:
      return true;
  }
}

/**
 * True if the code around `node` already treats platforms differently, so Windows is likely handled:
 * an `if`/ternary/`&&`/`switch` on the platform, an earlier `if (isWindows) return`, a table keyed by
 * platform, a function named after one (`openOnMac`), or a function that is only called from such code.
 */
export function isInsidePlatformCheck(node, sourceCode, visited = new Set()) {
  const isPlatformTest = (test) => mentionsPlatform(test, sourceCode);
  let child = node;
  for (const ancestor of sourceCode.getAncestors(node).reverse()) {
    if (ancestor.type === "IfStatement" || ancestor.type === "ConditionalExpression") {
      if (ancestor.test !== child && isPlatformTest(ancestor.test)) return true;
    } else if (ancestor.type === "LogicalExpression") {
      if (ancestor.left !== child && isPlatformTest(ancestor.left)) return true;
    } else if (ancestor.type === "SwitchStatement") {
      if (ancestor.discriminant !== child && isPlatformTest(ancestor.discriminant)) return true;
    } else if (ancestor.type === "Property") {
      const key = ancestor.key.type === "Identifier" ? ancestor.key.name : String(ancestor.key.value ?? "");
      if (/^(win32|darwin|linux|windows|macos?|posix|unix)$/i.test(key)) return true;
    } else if (ancestor.type === "BlockStatement" || ancestor.type === "Program") {
      const before = ancestor.body.slice(0, ancestor.body.indexOf(child));
      if (before.some((s) => s.type === "IfStatement" && isPlatformTest(s.test) && alwaysLeaves(s.consequent))) {
        return true;
      }
    } else if (/Function/.test(ancestor.type)) {
      const id = ancestor.id ?? (ancestor.parent?.type === "VariableDeclarator" ? ancestor.parent.id : null);
      if (id?.type === "Identifier") {
        if (PLATFORM_NAME.test(id.name) || MAC_WORD.test(id.name)) return true;
        if (isOnlyCalledInsidePlatformChecks(id, sourceCode, visited)) return true;
      }
    }
    child = ancestor;
  }
  return false;
}

function isOnlyCalledInsidePlatformChecks(id, sourceCode, visited) {
  if (visited.has(id)) return false;
  visited.add(id);
  const variable = findVariable(id, sourceCode);
  const uses = variable?.references.map((r) => r.identifier).filter((used) => used !== id) ?? [];
  const isExported = uses.some((used) => used.parent.type === "ExportSpecifier") || isExportedDeclaration(id);
  return uses.length > 0 && !isExported && uses.every((used) => isInsidePlatformCheck(used, sourceCode, visited));
}

function isExportedDeclaration(id) {
  const owner = id.parent.type === "VariableDeclarator" ? id.parent.parent : id.parent;
  return /^Export/.test(owner.parent?.type ?? "");
}

function alwaysLeaves(statement) {
  const last = statement.type === "BlockStatement" ? statement.body[statement.body.length - 1] : statement;
  if (!last) return false;
  if (["ReturnStatement", "ThrowStatement", "ContinueStatement", "BreakStatement"].includes(last.type)) return true;
  const call = last.type === "ExpressionStatement" ? last.expression : null;
  return call?.type === "CallExpression" && isProcessMember(call.callee, "exit");
}
