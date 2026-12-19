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
  if (callee.type === "Identifier") {
    const binding = resolveBinding(callee, sourceCode);
    if (binding?.module && modules.has(binding.module) && binding.imported) return binding.imported;
    return null;
  }
  if (callee.type === "MemberExpression" && callee.object.type === "Identifier") {
    const name = propertyName(callee);
    if (!name) return null;
    const binding = resolveBinding(callee.object, sourceCode);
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

function findVariable(identifier, sourceCode) {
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
 * position and every direct call of that function in the file. Otherwise null.
 */
export function parameterCalls(identifier, sourceCode) {
  const def = findVariable(identifier, sourceCode)?.defs[0];
  if (def?.type !== "Parameter") return null;
  const fn = def.node;
  const index = fn.params.findIndex((p) => (p.type === "AssignmentPattern" ? p.left : p) === def.name);
  const id = fn.id ?? (fn.parent?.type === "VariableDeclarator" ? fn.parent.id : null);
  if (index === -1 || id?.type !== "Identifier") return null;
  const calls = (findVariable(id, sourceCode)?.references ?? [])
    .map((r) => r.identifier.parent)
    .filter((p) => p?.type === "CallExpression" && p.callee.type === "Identifier" && p.callee.name === id.name);
  return { index, calls };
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
    const init = unwrapRequire(def.node.init);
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
const PLATFORM_NAME = /win(dows|32)|darwin|mac(os)?|linux|posix|unix/i;

/**
 * True if the code around `node` already treats platforms differently, so Windows is likely handled:
 * an `if`/ternary/`&&`/`switch` on the platform, an earlier `if (isWindows) return`, a table keyed by
 * platform, a function named after one (`openOnMac`), or a function that is only called from such code.
 */
export function isInsidePlatformCheck(node, sourceCode, visited = new Set()) {
  // Also `if (windows)` with `const windows = process.platform === "win32"` further up.
  const isPlatformTest = (test) =>
    PLATFORM_TEST.test(sourceCode.getText(test)) ||
    containsNode(
      test,
      (n) =>
        n.type === "Identifier" && PLATFORM_TEST.test(sourceCode.getText(resolveConst(n, sourceCode)).slice(0, 200)),
      sourceCode.visitorKeys,
    );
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
        if (PLATFORM_NAME.test(id.name)) return true;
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
