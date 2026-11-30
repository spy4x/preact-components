import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { assertType, type IsExact } from "@std/testing/types"
import type * as Source from "@spy4x/preact-playwright"
import { playwrightBaseConfig as fromPlaywright } from "@spy4x/preact-playwright"
import {
  type PlaywrightBaseConfig,
  playwrightBaseConfig,
  type PlaywrightBaseOptions,
  type PlaywrightBaseUse,
  type PlaywrightReporter,
} from "./playwright.ts"

describe("@spy4x/preact-system/playwright", () => {
  it("re-exports playwrightBaseConfig from @spy4x/preact-playwright, so old imports keep working", () => {
    expect(playwrightBaseConfig).toBe(fromPlaywright)
    const options: PlaywrightBaseOptions<object, Record<never, never>> = {
      baseURL: "http://x.test",
      ci: false,
      chromium: {},
    }
    expect(playwrightBaseConfig(options).use.baseURL).toBe("http://x.test")
  })

  it("re-exports each Playwright type unchanged, so an app importing one from here keeps compiling", () => {
    assertType<IsExact<PlaywrightReporter, Source.PlaywrightReporter>>(true)
    assertType<IsExact<PlaywrightBaseUse, Source.PlaywrightBaseUse>>(true)
    assertType<
      IsExact<PlaywrightBaseOptions<object, object>, Source.PlaywrightBaseOptions<object, object>>
    >(true)
    assertType<
      IsExact<PlaywrightBaseConfig<object, object>, Source.PlaywrightBaseConfig<object, object>>
    >(true)
  })
})
