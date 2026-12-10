import { extendTailwindMerge } from "tailwind-merge"

export { join } from "./join.ts"

/*
 * The theme's own Tailwind utilities (`@utility` in `theme/preset.css`) that share a group with
 * Tailwind's: without them `shadow-raised` is read as a shadow colour and `rounded-card` and
 * `pb-safe` as unknown, so `class="shadow-none"` cannot replace them. A hand-kept copy, because
 * importing the preset's text into every bundle that carries `cn` costs far more than it saves;
 * `cn.test.ts` reads the preset as it ships (`PRESET_CSS`) and fails when one is missing here.
 */
const config = {
  extend: {
    theme: {
      shadow: ["raised", "popover"],
      radius: ["card", "control", "primary"],
    },
    classGroups: {
      pb: [{ pb: ["safe", "safe-3", "dock"] }],
      ps: [{ ps: ["safe"] }],
    },
  },
}

/**
 * The extended merge, built on the first `cn` call rather than when the module loads: a call at
 * load time is a side effect the bundler must keep, so every module that imports `cn` without
 * calling it would still ship `tailwind-merge`.
 */
let merge: ReturnType<typeof extendTailwindMerge> | undefined

/**
 * Join conditional class names and resolve conflicting Tailwind utilities.
 *
 * Falsy inputs are dropped. The surviving string is then passed through `tailwind-merge`, so a
 * later utility wins over an earlier one in the same group (`cn("p-2", "p-4")` is `"p-4"`) instead
 * of both reaching the DOM and leaving the winner to CSS source order.
 *
 * The theme's shadow, radius and padding utilities (`shadow-raised`, `shadow-popover`,
 * `rounded-card`, `rounded-control`, `rounded-primary`, `pb-safe`, `pb-safe-3`, `pb-dock`,
 * `ps-safe`) join their Tailwind groups: `cn("shadow-raised", "shadow-none")` is `"shadow-none"`,
 * and a shadow colour class (`shadow-<colour>/<opacity>`) no longer removes the theme shadow (it
 * does not tint it either: the theme shadows set their own colours).
 *
 * `tailwind-merge` knows no other theme class — it does not know this repository's theme
 * component classes (`btn-*`, `pc-input`, `badge-*`, …), and it is not taught them here, because that
 * list would be hand-kept and would drift from `theme/`. Do not override a theme component class
 * through `class`; pick the variant through the component's own prop instead. Two theme classes
 * passed to `cn` are both kept — `cn("btn-primary", "btn-danger")` is `"btn-primary btn-danger"` —
 * `cn` resolves conflicts between Tailwind utilities only.
 *
 * `tailwind-merge` is about 28 KB minified, and every browser bundle that calls `cn` carries it.
 * Where the inputs cannot conflict, {@link join} does the same join without it.
 *
 * @param inputs Class names. Use `condition && "class"` to include a name
 * conditionally; `false`, `null` and `undefined` are skipped.
 * @returns One space-separated class string, `""` when nothing survives.
 */
export function cn(...inputs: Array<string | false | null | undefined>): string {
  merge ??= extendTailwindMerge(config)
  return merge(inputs.filter(Boolean).join(" "))
}
