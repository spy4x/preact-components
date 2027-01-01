import { assertEquals, assertThrows } from "@std/assert"
import {
  assertNoIncompleteAllowedRole,
  type AxeNodeLike,
  isOpaqueSurface,
  isPartiallyObscuredContrastNode,
} from "./axe-clean.ts"

Deno.test("isOpaqueSurface accepts opaque CSS colors with opacity 1", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["oklch(1 0 0)", "1"],
    ["rgb(255, 255, 255)", "1"],
    ["rgba(255, 255, 255, 1)", "1"],
    ["oklch(0.278 0.033 256.848 / 100%)", "1"],
    ["oklch(1 0 0 / 1)", "1"],
    ["rgb(255 255 255 / 100%)", "1"],
    ["hsl(0, 0%, 100%)", "1"],
    ["rgb(255, 255, 255)", "1.0"],
  ]
  for (const [backgroundColor, opacity] of cases) {
    assertEquals(isOpaqueSurface(backgroundColor, opacity), true, `${backgroundColor} / ${opacity}`)
  }
})

Deno.test("isOpaqueSurface rejects translucent, transparent, empty, and non-opaque values", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["rgba(0, 0, 0, 0)", "1"],
    ["rgba(255, 255, 255, 0.5)", "1"],
    ["rgba(255, 255, 255, 50%)", "1"],
    ["hsla(0, 0%, 100%, 0.5)", "1"],
    ["oklch(1 0 0 / 0.85)", "1"],
    ["oklch(1 0 0 / 50%)", "1"],
    ["oklch(1 0 0 / .5)", "1"],
    ["oklch(1 0 0 / 0)", "1"],
    ["oklch(1 0 0 / none)", "1"],
    ["rgb(255 255 255 / 0.5)", "1"],
    ["transparent", "1"],
    ["TRANSPARENT", "1"],
    ["", "1"],
    ["rgb(255, 255, 255)", "0.99"],
    ["rgb(255, 255, 255)", "0"],
    ["rgb(255, 255, 255)", ""],
    ["rgb(255, 255, 255)", "abc"],
    ["rgb(255, 255, 255)", "NaN"],
  ]
  for (const [backgroundColor, opacity] of cases) {
    assertEquals(
      isOpaqueSurface(backgroundColor, opacity),
      false,
      `${backgroundColor} / ${opacity}`,
    )
  }
})

Deno.test("isPartiallyObscuredContrastNode accepts elmPartiallyObscured in any, all, or none", () => {
  const cases: readonly (readonly [string, AxeNodeLike])[] = [
    ["in any", { any: [{ data: { messageKey: "elmPartiallyObscured" } }], all: [], none: [] }],
    ["in all", { any: [], all: [{ data: { messageKey: "elmPartiallyObscured" } }], none: [] }],
    ["in none", { any: [], all: [], none: [{ data: { messageKey: "elmPartiallyObscured" } }] }],
    [
      "across buckets",
      {
        any: [{ data: { messageKey: "elmPartiallyObscured" } }],
        all: [{ data: {} }],
        none: [{ data: { messageKey: "elmPartiallyObscured" } }],
      },
    ],
  ]
  for (const [label, node] of cases) {
    assertEquals(isPartiallyObscuredContrastNode(node), true, label)
  }
})

Deno.test("isPartiallyObscuredContrastNode rejects other, mixed, missing, and non-string keys", () => {
  const cases: readonly (readonly [string, AxeNodeLike])[] = [
    [
      "elmPartiallyObscuring",
      { any: [{ data: { messageKey: "elmPartiallyObscuring" } }], all: [], none: [] },
    ],
    ["bgGradient", { any: [{ data: { messageKey: "bgGradient" } }], all: [], none: [] }],
    ["bgImage", { any: [{ data: { messageKey: "bgImage" } }], all: [], none: [] }],
    ["imgNode", { any: [{ data: { messageKey: "imgNode" } }], all: [], none: [] }],
    ["pseudoContent", { any: [{ data: { messageKey: "pseudoContent" } }], all: [], none: [] }],
    [
      "mixed elmPartiallyObscured and bgGradient",
      {
        any: [{ data: { messageKey: "elmPartiallyObscured" } }],
        all: [{ data: { messageKey: "bgGradient" } }],
        none: [],
      },
    ],
    ["missing data", { any: [{}], all: [], none: [] }],
    ["null data", { any: [{ data: null }], all: [], none: [] }],
    ["missing messageKey", { any: [{ data: { contrastRatio: 1.5 } }], all: [], none: [] }],
    ["numeric messageKey", { any: [{ data: { messageKey: 42 } }], all: [], none: [] }],
    ["null messageKey", { any: [{ data: { messageKey: null } }], all: [], none: [] }],
    ["empty string messageKey", { any: [{ data: { messageKey: "" } }], all: [], none: [] }],
    ["empty check arrays", { any: [], all: [], none: [] }],
  ]
  for (const [label, node] of cases) {
    assertEquals(isPartiallyObscuredContrastNode(node), false, label)
  }
})

Deno.test("assertNoIncompleteAllowedRole passes when aria-allowed-role is absent", () => {
  assertNoIncompleteAllowedRole("#demo", [])
  assertNoIncompleteAllowedRole("#demo", [
    { id: "color-contrast", nodes: [{ target: ["span"] }] },
  ])
})

Deno.test("assertNoIncompleteAllowedRole throws on undecided aria-allowed-role nodes", () => {
  assertThrows(
    () =>
      assertNoIncompleteAllowedRole("#demo", [
        {
          id: "aria-allowed-role",
          nodes: [{ target: ['li[role="group"]'] }, { target: ["iframe", "li"] }],
        },
      ]),
    Error,
    '#demo: axe could not decide aria-allowed-role on li[role="group"], iframe li',
  )
  assertThrows(
    () => assertNoIncompleteAllowedRole("#demo", [{ id: "aria-allowed-role", nodes: [] }]),
    Error,
    "#demo: axe could not decide aria-allowed-role",
  )
})
