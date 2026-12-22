import generated from "../../.ringmaster/generated.json" with { type: "json" }

Deno.test("The merge recipe lists existing generated files and directories", async () => {
  const root = new URL("../../", import.meta.url)
  const files: string[] = generated.files
  if (!files.length) {
    throw new Error("List the generated outputs in .ringmaster/generated.json")
  }
  for (const path of files) {
    const directory = path.endsWith("/")
    const entry = await Deno.lstat(new URL(path.replace(/\/$/, ""), root)).catch((error) => {
      if (!(error instanceof Deno.errors.NotFound)) throw error
    })
    if (!(directory ? entry?.isDirectory : entry?.isFile)) {
      throw new Error(
        `Expected a ${directory ? "directory" : "file"} at ${path}. ` +
          "Regenerate it or correct .ringmaster/generated.json.",
      )
    }
  }
})
