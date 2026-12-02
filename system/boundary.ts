/**
 * A lint rule that keeps a folder of screens pure: props in, callbacks out.
 *
 * It reports a module that imports a signals store, a router or an app's own code, or that reaches
 * for `fetch`, `window` or another browser global. State and transport belong to the app that
 * renders the screen; the screen gets them through props and ports.
 *
 * {@link boundaryPlugin} builds a Deno lint plugin from the lists in {@link BoundaryOptions}, and
 * {@link checkModule} runs that plugin over one module's source and returns what it found. Run it
 * from a test that walks the folder rather than listing the plugin under `lint.plugins` in a
 * workspace's `deno.json`: with a lint plugin in the workspace config, the `deno info` calls a Vite
 * plugin makes at startup stalled on the `node_modules` lock, and the app never started.
 *
 * `checkModule` calls `Deno.lint.runPlugin`, which Deno provides only under `deno test`. The types
 * here describe only the slice of Deno's lint API the rule uses: Deno declares the rest in its
 * unstable library, which a published module may not reference.
 *
 * @module
 */

/** Import sources a screen must not use by default: signals stores and the router. */
export const DEFAULT_FORBIDDEN_PACKAGES: readonly string[] = [
  "@preact/signals",
  "@preact/signals-core",
  "@spy4x/preact-signals",
  "wouter-preact",
]

/** Globals a screen must not read by default: each fetches, routes or reads the page. */
export const DEFAULT_FORBIDDEN_GLOBALS: readonly string[] = [
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "window",
  "document",
  "location",
  "history",
  "navigator",
  "localStorage",
  "sessionStorage",
]

/** One export a module must not import by name, and why: {@link BoundaryOptions.forbiddenNames}. */
export interface ForbiddenName {
  /** The exported name, such as `"RailShell"`. */
  name: string
  /** The package that exports it; a subpath, a version or a `jsr:`/`npm:` prefix matches too. */
  from: string
  /** What to do instead, ready to print after the name. */
  reason: string
}

/**
 * Exports app code must not import by default: `RailShell` and the deprecated `Shell`, because
 * every app draws `AppShell`, which owns the frame, so no app builds its own chrome around the rail
 * or draws a second frame.
 */
export const DEFAULT_FORBIDDEN_NAMES: readonly ForbiddenName[] = [
  { name: "RailShell", from: "@spy4x/preact-system", reason: "draw AppShell instead." },
  { name: "Shell", from: "@spy4x/preact-system", reason: "draw AppShell instead." },
]

/** What {@link boundaryPlugin} and {@link checkModule} forbid. Every list is optional. */
export interface BoundaryOptions {
  /**
   * Package names a screen must not import, with or without a `jsr:` or `npm:` prefix; a subpath
   * of one is forbidden too. Defaults to {@link DEFAULT_FORBIDDEN_PACKAGES}.
   */
  forbiddenPackages?: readonly string[]
  /**
   * Import prefixes that point into an app, such as `"@api/"`. A source starting with one is
   * forbidden. Defaults to none: only the app knows its own aliases.
   */
  appAliases?: readonly string[]
  /**
   * Directory names that hold apps, such as `"apps"`. A relative import whose resolved path passes
   * through one is forbidden. Defaults to none.
   */
  appDirectories?: readonly string[]
  /** Global names a screen must not read. Defaults to {@link DEFAULT_FORBIDDEN_GLOBALS}. */
  forbiddenGlobals?: readonly string[]
  /**
   * Exports a module must not import or re-export by name from a package. Defaults to
   * {@link DEFAULT_FORBIDDEN_NAMES}; pass `[]` to allow every name.
   */
  forbiddenNames?: readonly ForbiddenName[]
}

/** One place {@link checkModule} found a module breaking the boundary. */
export interface BoundaryViolation {
  /** Why it is forbidden, ready to print. */
  message: string
  /** Start and end character offsets of the offending node in the source. */
  range: [number, number]
}

/** Whether an import source names a package: itself, a subpath, a version or a scheme of it. */
function namesPackage(source: string, name: string): boolean {
  const bare = source.replace(/^(jsr|npm):/, "")
  return bare === name || bare.startsWith(`${name}/`) || bare.startsWith(`${name}@`)
}

/**
 * Why importing `names` from `source` is forbidden, or `null` when every name is allowed.
 *
 * @param source The import specifier as written.
 * @param names The exported names the module takes from it, as imported or re-exported.
 * @param options The list to check against; see {@link BoundaryOptions.forbiddenNames}.
 */
export function forbiddenName(
  source: string,
  names: readonly string[],
  options: BoundaryOptions = {},
): string | null {
  const rule = (options.forbiddenNames ?? DEFAULT_FORBIDDEN_NAMES).find((rule) =>
    names.includes(rule.name) && namesPackage(source, rule.from)
  )
  return rule ? `"${rule.name}" from "${source}" is not for app code; ${rule.reason}` : null
}

/**
 * Why an import source is forbidden for a module at `filename`, or `null` when it is allowed.
 *
 * @param source The import specifier as written.
 * @param filename Absolute path of the importing module; resolves a relative `source`.
 * @param options The lists to check against; see {@link BoundaryOptions} for the defaults.
 */
export function forbiddenImport(
  source: string,
  filename: string,
  options: BoundaryOptions = {},
): string | null {
  const packages = options.forbiddenPackages ?? DEFAULT_FORBIDDEN_PACKAGES
  if (packages.some((name) => namesPackage(source, name))) {
    return `"${source}" is a store or a router; take state as props, report through callbacks.`
  }
  if ((options.appAliases ?? []).some((alias) => source.startsWith(alias))) {
    return `"${source}" is app code; a screen must not import from an app.`
  }
  const directories = options.appDirectories ?? []
  if (source.startsWith(".") && directories.length > 0) {
    const base = filename.replaceAll("\\", "/")
    const resolved = new URL(source, `file://${base.startsWith("/") ? "" : "/"}${base}`).pathname
    const segments = resolved.split("/")
    if (directories.some((directory) => segments.includes(directory))) {
      return `"${source}" is app code; a screen must not import from an app.`
    }
  }
  return null
}

/**
 * One node of Deno's lint syntax tree, as much of it as the rule reads. Every other field is read
 * by name and narrowed where it is used, so each of Deno's own node types fits this shape.
 */
export interface BoundaryLintNode {
  /** The node's kind, such as `"Identifier"` or `"ImportDeclaration"`. */
  type: string
  /** Start and end character offsets in the source. */
  range: [number, number]
  /** The node that contains this one. */
  parent: unknown
}

/** What a rule gets from Deno's linter: the file it runs over, and a way to report. */
export interface BoundaryRuleContext {
  /** Absolute path of the module being linted. */
  filename: string
  /** Record one violation over a range of the source. */
  report(violation: { range: [number, number]; message: string }): void
}

/** A Deno lint plugin, typed as far as {@link boundaryPlugin} builds one. */
export interface BoundaryLintPlugin {
  /** The plugin name; a rule's id is `<name>/<rule>`. */
  name: string
  /** Each rule builds its node visitors from the context. */
  rules: Record<string, {
    create(context: BoundaryRuleContext): Record<string, (node: BoundaryLintNode) => void>
  }>
}

/** A field of a node that this module's types do not declare, or `undefined`. */
function field(node: unknown, name: string): unknown {
  return typeof node === "object" && node !== null
    ? (node as Record<string, unknown>)[name]
    : undefined
}

/** The specifier an import, a re-export or a dynamic import names, when it is a plain string. */
function sourceOf(node: BoundaryLintNode): string | null {
  const source = field(node, "source")
  const value = field(source, "value")
  return field(source, "type") === "Literal" && typeof value === "string" ? value : null
}

/**
 * The exported names an import or a re-export takes from its source: each specifier's imported
 * name, or, in a re-export, its local one. A default or namespace import takes no name.
 */
function importedNames(node: BoundaryLintNode): string[] {
  const specifiers = field(node, "specifiers")
  if (!Array.isArray(specifiers)) return []
  return specifiers.flatMap((specifier) => {
    const type = field(specifier, "type")
    const named = type === "ImportSpecifier"
      ? field(specifier, "imported")
      : type === "ExportSpecifier"
      ? field(specifier, "local")
      : undefined
    const name = field(named, "name") ?? field(named, "value")
    return typeof name === "string" ? [name] : []
  })
}

/** Whether an identifier here names a variable, rather than a property or a key. */
function isReference(node: BoundaryLintNode): boolean {
  const parent = node.parent
  const type = field(parent, "type")
  const computed = field(parent, "computed") === true
  if (type === "MemberExpression" && field(parent, "property") === node && !computed) return false
  const keyed = ["Property", "TSPropertySignature", "PropertyDefinition", "MethodDefinition"]
  if (keyed.includes(type as string) && field(parent, "key") === node && !computed) return false
  // The name another module exports, as `navigator` in `import { navigator as nav }`.
  return !(type === "ImportSpecifier" && field(parent, "imported") === node)
}

/** For each kind of node that declares a name, the field that holds the declared identifier. */
const DECLARING_FIELD: Record<string, string> = {
  VariableDeclarator: "id",
  FunctionDeclaration: "id",
  FunctionExpression: "id",
  ClassDeclaration: "id",
  CatchClause: "param",
  RestElement: "argument",
  AssignmentPattern: "left",
  ImportSpecifier: "local",
  ImportDefaultSpecifier: "local",
  ImportNamespaceSpecifier: "local",
  TSParameterProperty: "parameter",
}

/**
 * Whether an identifier declares a name of the module's own: a variable, a function or class, a
 * parameter, a destructured name, a caught error or an import.
 */
function isBinding(node: BoundaryLintNode): boolean {
  const parent = node.parent
  const type = String(field(parent, "type"))
  const params = field(parent, "params")
  if (Array.isArray(params) && params.includes(node)) return true
  if (type === "ArrayPattern") return true
  if (type === "Property") {
    return field(parent, "value") === node &&
      field(field(parent, "parent"), "type") === "ObjectPattern"
  }
  return type in DECLARING_FIELD && field(parent, DECLARING_FIELD[type]) === node
}

/** Whether an identifier is a property read off the global object, as in `globalThis.fetch`. */
function isGlobalProperty(node: BoundaryLintNode): boolean {
  const parent = node.parent
  if (field(parent, "type") !== "MemberExpression" || field(parent, "property") !== node) {
    return false
  }
  const object = field(parent, "object")
  const name = field(object, "name")
  return field(object, "type") === "Identifier" && (name === "globalThis" || name === "self")
}

/**
 * Build the Deno lint plugin `ui` with one rule, `boundary`, from the lists in `options`.
 *
 * To lint with it, export the result as the default export of a module of your own and run it with
 * `Deno.lint.runPlugin`, or list that module under `lint.plugins` (see the module note on why a
 * test is the safer place).
 */
export function boundaryPlugin(options: BoundaryOptions = {}): BoundaryLintPlugin {
  const globals = new Set(options.forbiddenGlobals ?? DEFAULT_FORBIDDEN_GLOBALS)
  return {
    name: "ui",
    rules: {
      boundary: {
        create(context) {
          const checkSource = (node: BoundaryLintNode) => {
            const source = sourceOf(node)
            if (source === null) return
            const reason = forbiddenImport(source, context.filename, options) ??
              forbiddenName(source, importedNames(node), options)
            if (reason) context.report({ range: node.range, message: reason })
          }
          // A name the module declares anywhere, such as a `location` prop, is its own, not the
          // global: its reads are reported only off the global object. One scope per module keeps
          // the rule short; a module that shadows a global in one function is left alone in all.
          const declared = new Set<string>()
          const reads: { name: string; node: BoundaryLintNode; global: boolean }[] = []
          return {
            ImportDeclaration: checkSource,
            ExportNamedDeclaration: checkSource,
            ExportAllDeclaration: checkSource,
            ImportExpression: checkSource,
            Identifier(node) {
              const name = field(node, "name")
              if (typeof name !== "string" || !globals.has(name)) return
              if (isGlobalProperty(node)) reads.push({ name, node, global: true })
              else if (isBinding(node)) declared.add(name)
              else if (isReference(node)) reads.push({ name, node, global: false })
            },
            "Program:exit"() {
              for (const { name, node, global } of reads) {
                if (!global && declared.has(name)) continue
                context.report({
                  range: node.range,
                  message: `"${name}" reaches outside the screen; take it through props instead.`,
                })
              }
            },
          }
        },
      },
    },
  }
}

/** `Deno.lint.runPlugin`, declared here because Deno types it only in its unstable library. */
type RunPlugin = (
  plugin: BoundaryLintPlugin,
  filename: string,
  source: string,
) => { message: string; range: [number, number] }[]

/**
 * Check one module's source against the boundary and return every violation Deno reports.
 *
 * Works only under `deno test`: anywhere else `Deno.lint.runPlugin` throws Deno's own error.
 *
 * @param source The module's text.
 * @param options The lists to check against, plus `filename`: the module's absolute path, which
 *   resolves relative imports and picks the parser (`.tsx` for JSX). Defaults to `/module.tsx`.
 */
export function checkModule(
  source: string,
  options: BoundaryOptions & { filename?: string } = {},
): BoundaryViolation[] {
  const { runPlugin } = (Deno as unknown as { lint: { runPlugin: RunPlugin } }).lint
  const filename = options.filename ?? "/module.tsx"
  return runPlugin(boundaryPlugin(options), filename, source)
    .map(({ message, range }) => ({ message, range: [range[0], range[1]] as [number, number] }))
}
