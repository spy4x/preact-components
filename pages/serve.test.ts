/**
 * Containment checks for the preview server ({@link serveDist}): a request that stays inside
 * `dist/` is served, while one that traverses out — including into a sibling folder whose name
 * starts with `dist` (#1805) — is refused with 403.
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { join } from "node:path"
import { serveDist } from "./serve.ts"

describe("serveDist", () => {
  it("serves files inside dist and refuses a sibling directory sharing the dist prefix", async () => {
    const temp = await Deno.makeTempDir({ prefix: "serve-dist-test-" })
    const dist = join(temp, "dist")
    const sibling = join(temp, "dist-other")
    await Deno.mkdir(dist)
    await Deno.mkdir(sibling)
    await Deno.writeTextFile(join(dist, "index.html"), "<h1>ok</h1>")
    await Deno.writeTextFile(join(dist, "..notes.txt"), "inside")
    await Deno.writeTextFile(join(sibling, "x"), "secret sibling")
    await Deno.writeTextFile(join(temp, "outside.txt"), "secret parent")

    const server = await serveDist(dist, "/", 0)
    try {
      const ok = await fetch(`${server.url}index.html`)
      expect(ok.status).toBe(200)
      expect(await ok.text()).toBe("<h1>ok</h1>")

      const root = await fetch(server.url)
      expect(root.status).toBe(200)
      expect(await root.text()).toBe("<h1>ok</h1>")

      const dotDotFile = await fetch(`${server.url}..notes.txt`)
      expect(dotDotFile.status).toBe(200)
      expect(await dotDotFile.text()).toBe("inside")

      // `%2f` survives `new URL` parsing and becomes `/` in `decodeURIComponent`, so the server
      // receives `../dist-other/x` as the relative path inside `serveFile`.
      const siblingResponse = await fetch(`${server.url}..%2fdist-other/x`)
      expect(siblingResponse.status).toBe(403)
      await siblingResponse.body?.cancel()

      const parentResponse = await fetch(`${server.url}..%2foutside.txt`)
      expect(parentResponse.status).toBe(403)
      await parentResponse.body?.cancel()
    } finally {
      await server.close()
    }

    const subServer = await serveDist(dist, "/sub/", 0)
    try {
      const outsideBase = await fetch(`http://127.0.0.1:${subServer.port}/index.html`)
      expect(outsideBase.status).toBe(404)
      await outsideBase.body?.cancel()

      const insideBase = await fetch(`${subServer.url}index.html`)
      expect(insideBase.status).toBe(200)
      expect(await insideBase.text()).toBe("<h1>ok</h1>")
    } finally {
      await subServer.close()
      await Deno.remove(temp, { recursive: true })
    }
  })
})
