/**
 * Reads which module imports which out of the sources' text, so the browser specs a change can
 * affect are found without a bundler (`pages/e2e/select.ts`).
 *
 * It relies on `deno fmt` keeping every static import and re-export at the start of a line, and on
 * `deno task check` proving that each one resolves. Text it reads wrongly, such as an import inside
 * a guide snippet, only adds a dependency. A line it cannot read throws, and the caller then runs
 * every spec.
 *
 * @module
 */

/** The files a graph is built from: each path relative to the repository, with its text. */
export type Sources = ReadonlyMap<string, string>
/** Every module with the modules it uses when it runs. */
export type ImportGraph = ReadonlyMap<string, ReadonlySet<string>>

interface Statement {
  specifier: string
  /** Each name taken from the module, by the name this statement gives it; `undefined` for all. */
  names?: Map<string, string>
}

const STATEMENT =
  /^(?:import|export)\s+(type\s+)?(?:(\*(?:\s+as\s+[\w$]+)?|(?:[\w$]+\s*,\s*)?\{[^}]*\}|[\w$]+)\s+from\s+)?"([^"\n]+)"/gm
const DYNAMIC = /\bimport\(\s*(?:"([^"\n]+)"\s*[,)]|[^)\s])/g

/** The runtime imports and re-exports of one module; type-only ones are erased, so left out. */
function readStatements(path: string, text: string): Statement[] {
  const statements: Statement[] = []
  const starts = new Set<number>()
  for (const { index, 1: typeOnly, 2: clause, 3: specifier } of text.matchAll(STATEMENT)) {
    starts.add(index)
    if (typeOnly) continue
    if (!clause || clause.startsWith("*")) {
      statements.push({ specifier })
      continue
    }
    const names = new Map<string, string>()
    const [head, list = ""] = clause.split("{")
    if (/\w/.test(head)) names.set(head.replace(",", "").trim(), "default")
    for (const item of list.replace("}", "").replace(/\/\/.*$/gm, "").split(",")) {
      const [name, alias = name] = item.trim().split(/\s+as\s+/)
      if (name && !/^type\s/.test(name)) names.set(alias, name)
    }
    if (names.size > 0) statements.push({ specifier, names })
  }
  for (const { index } of text.matchAll(/^(?:import\s|export\s+(?:type\s+)?\*)/gm)) {
    if (!starts.has(index)) throw new Error(`${path} has an import this script cannot read`)
  }
  return statements
}

/** Whether a module is a package's list of exports, which named imports are followed through. */
export function isEntry(path: string): boolean {
  return /(^|\/)\+index\.tsx?$/.test(path)
}

/**
 * Build the import graph.
 *
 * A named import through a package's `+index` file depends on the module that exports the name, not
 * on the whole package. A namespace or side-effect import, or a name the entry does not re-export,
 * depends on the entry itself, and so on everything it reaches.
 *
 * @param sources The modules.
 * @param packages Each package import, such as `@spy4x/preact-ui/button`, with the module it opens.
 * @throws When an import cannot be read, or names a `@spy4x/preact-*` path that is not in `packages`.
 */
export function importGraph(sources: Sources, packages: ReadonlyMap<string, string>): ImportGraph {
  const read = new Map([...sources].map(([path, text]) => [path, readStatements(path, text)]))

  const resolve = (from: string, specifier: string): string | undefined => {
    if (specifier.startsWith(".")) {
      return decodeURIComponent(new URL(specifier, `file:///${from}`).pathname.slice(1))
    }
    const target = packages.get(specifier)
    if (!target && specifier.startsWith("@spy4x/preact-")) {
      throw new Error(`${from} imports ${specifier}, which no package exports`)
    }
    return target
  }
  const origin = (module: string, name: string): string => {
    if (!isEntry(module)) return module
    for (const { specifier, names } of read.get(module) ?? []) {
      const original = names?.get(name)
      const next = original && resolve(module, specifier)
      if (next) return origin(next, original)
    }
    return module
  }

  const graph = new Map<string, Set<string>>()
  for (const [path, text] of sources) {
    const uses = new Set<string>()
    for (const { specifier, names } of read.get(path)!) {
      const target = resolve(path, specifier)
      if (!target) continue
      if (!names) uses.add(target)
      else for (const name of names.values()) uses.add(origin(target, name))
    }
    for (const [, specifier] of text.matchAll(DYNAMIC)) {
      // An address made up at run time can name any module.
      const targets = specifier ? [resolve(path, specifier)] : sources.keys()
      for (const target of targets) if (target) uses.add(target)
    }
    graph.set(path, uses)
  }
  return graph
}

/** The module itself and every module that imports it, directly or through others. */
export function dependants(graph: ImportGraph, module: string): Set<string> {
  const found = new Set([module])
  // A set visits what is added while it is being walked.
  for (const current of found) {
    for (const [path, uses] of graph) if (uses.has(current)) found.add(path)
  }
  return found
}
