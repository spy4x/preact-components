/**
 * `ScreenTour`: a product walkthrough. Named steps as tabs beside one framed screenshot that swaps
 * when a step is picked, for a product or case-study page.
 *
 * It composes its classes with `join`, never `cn`, and draws its frame with the same chrome as
 * `WindowFrame` (`frame-chrome.tsx`), so an island that renders it carries no `tailwind-merge`
 * (`island-bundle.test.ts`). The arrow-key map is `Tabs`' own {@link nextTabIndex}.
 *
 * @module
 */

import { useSignal } from "@preact/signals"
import { join } from "@spy4x/preact-cn/join"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { isRightToLeft } from "./direction.ts"
import { buttonClassesJoined } from "./button-classes.ts"
import { FrameChrome } from "./frame-chrome.tsx"
import { Lightbox } from "./lightbox.tsx"
import { nextTabIndex } from "./tabs.tsx"
import { useLabels } from "./i18n.tsx"

/** The screenshot of one {@link ScreenTourStep}. */
export interface ScreenTourImage {
  /** The full image, also what "View full size" shows. */
  src: string
  /** What the screenshot shows. Required and not blank: it is also the caption under the frame. */
  alt: string
  /** The image's intrinsic width, so the frame keeps its size while the image loads. */
  width: number
  /** The image's intrinsic height. */
  height: number
  /** Smaller copies for the frame, as an `<img srcset>`. */
  srcset?: string
  /** The `<img sizes>` that goes with `srcset`. */
  sizes?: string
}

/** One step of a {@link ScreenTour}: a tab, its screenshot and its line of text. */
export interface ScreenTourStep {
  /**
   * Stable identity, unique in the document. The tab is `${id}-tab` and its panel `${id}-panel`, as
   * in `Tabs`, and it is what `onSelect` reports.
   */
  id: string
  /** The tab's name, a few words. */
  label: string
  /** One line about the step, under the caption. Every step's text is in the server-rendered HTML. */
  text?: ComponentChildren
  /**
   * A small label shown above the first step of a run of steps with the same group, in the vertical
   * list from 1024 px; below 1024 px the selected step's group shows above the frame instead.
   * Decorative: the tabs keep their own names.
   */
  group?: string
  /** The screenshot. */
  image: ScreenTourImage
}

/** Props of {@link ScreenTour}. */
export interface ScreenTourProps {
  /** The steps, in order; at least one. */
  steps: readonly ScreenTourStep[]
  /**
   * The frame drawn around the screenshot: `plain` (the border and surface alone) for most product
   * screens, `browser` when the address matters, or `phone`.
   */
  frame: "plain" | "browser" | "phone"
  /** The address in the browser frame's bar. Decorative; the plain and phone frames show none. */
  browserUrl?: string
  /** Number the tabs 1, 2, 3, for a sequence a person follows in order. */
  numbered?: boolean
  /**
   * Set on the first screenshot as `fetchpriority`. Left out by default: only the page knows whether
   * the tour is its largest first-screen image.
   */
  fetchPriority?: "high" | "low" | "auto"
  /**
   * Set `loading="lazy"` on the first screenshot, for a tour below the page's first screen, so it
   * does not compete with the page's real first image. Defaults to `false`. Another screenshot
   * loads when its step is picked, so it never gets `loading`.
   */
  lazy?: boolean
  /** Called with a step's `id` each time the person picks another step, never on the first render. */
  onSelect?: (id: string) => void
  /** Accessible name of the tab list. Defaults to `"Screens"`. */
  label?: string
  /** The words of the button that opens the screenshot in the lightbox. Defaults to `"View full size"`. */
  viewFullSizeLabel?: string
  /**
   * Extra utilities for "View full size", appended after its secondary-button classes and not merged
   * into them, so an app can give it its own button look. To replace one of its own utilities, such
   * as `rounded-md`, mark the replacement important with a trailing `!`: `rounded-full!`.
   */
  viewFullSizeClass?: string
  /** The lightbox's close control. Defaults to `"Close"`. */
  closeLabel?: string
  /** The lightbox's previous control. Defaults to `"Previous image"`. */
  previousLabel?: string
  /** The lightbox's next control. Defaults to `"Next image"`. */
  nextLabel?: string
  /** The lightbox's counter. Defaults to `` (position, total) => `${position} of ${total}` ``. */
  counterLabel?: (position: number, total: number) => string
  /** Extra utilities for the root, appended after its own and not merged into them. */
  class?: string
}

/** Below 1024 px a row that scrolls inside itself; from 1024 px a column. `p-1` keeps the focus ring. */
const listClass =
  "flex min-w-0 gap-2 overflow-x-auto p-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:p-0"

const tabBase =
  "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-3 whitespace-nowrap rounded-md border px-3 py-2 text-start text-sm font-medium transition-colors lg:w-full lg:whitespace-normal focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"
const tabSelected = "border-selected bg-selected-soft text-selected lg:border-transparent"
const tabIdle =
  "border-subtle text-muted hover:bg-hover hover:text-foreground lg:border-transparent"

const numberClass =
  "inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-current text-xs tabular-nums"

const groupClass = "hidden px-3 pt-4 pb-1 text-xs font-medium text-muted first:pt-0 lg:block"

/** Every layer in a stack shares one grid cell, so the stack is as tall as its tallest layer. */
const layer = "[grid-area:1/1] motion-safe:duration-150"
/**
 * A layer coming in fades its opacity only, so it is `visible` (and can take the focus) from the
 * first frame; a layer going out also transitions `visibility`, so it stays visible while it fades.
 */
const shown = "opacity-100 motion-safe:transition-opacity"
const leaving = "motion-safe:transition-[opacity,visibility]"
const gone = `invisible opacity-0 ${leaving}`

/**
 * The panels' stack, and a panel that is not selected. Only where scripts run (`scripting:
 * enabled`): there the server markup already stacks the texts in one cell, so hydration moves
 * nothing, while a reader without scripts gets every step's text in a column.
 */
const panelStack = "relative flex flex-col gap-6 [@media(scripting:enabled)]:grid"
/**
 * A panel that is not selected also leaves the flow where scripts run, so the stack is as tall as
 * the selected step's text alone: a step without text leaves no gap above "View full size".
 */
const panelGone =
  "[@media(scripting:enabled)]:invisible [@media(scripting:enabled)]:opacity-0 [@media(scripting:enabled)]:absolute [@media(scripting:enabled)]:inset-x-0 [@media(scripting:enabled)]:top-0"

const panelClass =
  "flex flex-col gap-1 rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"

/** `id` of the tab of step `id`. */
function tabId(id: string): string {
  return `${id}-tab`
}

/** `id` of the panel of step `id`. */
function panelId(id: string): string {
  return `${id}-panel`
}

/**
 * Index of the step a key press on the tab at `current` moves to: `Tabs`' {@link nextTabIndex},
 * with Up and Down stepping like Left and Right, because the list is a column from 1024 px and a
 * row below it. Wraps at both ends; Home and End jump. In a right-to-left page Left and Right swap,
 * and Up and Down still go to the previous and the next step.
 *
 * @param key Value of `KeyboardEvent.key`.
 * @param current Index of the focused tab.
 * @param count Number of steps.
 * @param rtl Whether the list lays out right to left. Defaults to `false`.
 * @returns The index to move to, or `undefined` for a key the tour does not own.
 */
export function nextStepIndex(
  key: string,
  current: number,
  count: number,
  rtl = false,
): number | undefined {
  const [back, forward] = rtl ? ["ArrowRight", "ArrowLeft"] : ["ArrowLeft", "ArrowRight"]
  const rowKey = key === "ArrowUp" ? back : key === "ArrowDown" ? forward : key
  return nextTabIndex(rowKey, current, count, [], rtl)
}

/** The English words of `ScreenTour`, each one a prop of its own. */
const SCREEN_TOUR_LABELS: Required<Pick<ScreenTourProps, "label" | "viewFullSizeLabel">> = {
  label: "Screens",
  viewFullSizeLabel: "View full size",
}

/**
 * A product walkthrough: named steps as tabs, beside one plain, browser or phone frame whose
 * screenshot swaps when a step is picked, with the step's caption and line of text under it.
 *
 * The tabs are a column from 1024 px and a row that scrolls inside itself below. The tab list is one
 * Tab stop; the arrow keys move and select, Home and End jump. The server renders the first step
 * selected and every step's caption and text: under `scripting: none` they all show, and where
 * scripts run only the selected one does, already in the server markup, so hydration shifts nothing. Only the first screenshot is in the HTML (and so
 * eager, unless `lazy`); another loads the first time its step is picked. Screenshots and texts cross-fade in
 * 150 ms, and switch at once under reduced motion. Every screenshot shows whole, in its own shape,
 * at the top of the frame. From the start the frame fits the tallest step's `width` and `height`,
 * and a phone screen is at least 9:19, so switching steps never makes the frame jump. "View full size" links to the image and, once
 * hydrated, opens it in `Lightbox`, whose Previous and Next move the tour along with it.
 *
 * @param props The steps, the frame and the labels, see {@link ScreenTourProps}.
 * @returns The tour's root `<div>`.
 * @throws When `steps` is empty, or a step's image has a blank `alt`.
 */
export function ScreenTour(
  {
    steps,
    frame,
    browserUrl,
    numbered = false,
    fetchPriority,
    lazy = false,
    onSelect,
    label: labelProp,
    viewFullSizeLabel: viewFullSizeLabelProp,
    viewFullSizeClass,
    closeLabel,
    previousLabel,
    nextLabel,
    counterLabel,
    class: className,
  }: ScreenTourProps,
): JSX.Element {
  const { label, viewFullSizeLabel } = useLabels(
    "ScreenTour",
    SCREEN_TOUR_LABELS,
    { label: labelProp, viewFullSizeLabel: viewFullSizeLabelProp },
  )
  if (steps.length === 0) throw new Error("ScreenTour needs at least one step")
  for (const step of steps) {
    if (step.image.alt.trim() === "") {
      throw new Error(`ScreenTour step "${step.id}" needs an image alt: it is also the caption`)
    }
  }

  const selected = useSignal(steps[0].id)
  const visited = useSignal<readonly string[]>([steps[0].id])
  const hydrated = useSignal(false)
  const lightboxOpen = useSignal(false)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    hydrated.value = true
  }, [])

  const selectedIndex = Math.max(0, steps.findIndex((step) => step.id === selected.value))
  const current = steps[selectedIndex]
  const tallest =
    steps.reduce((most, step) =>
      step.image.height / step.image.width > most.image.height / most.image.width ? step : most
    ).image
  const grouped = steps.some((step) => step.group !== undefined)
  const isHydrated = hydrated.value
  // The `id` of the group label in force for each tab, so the tab names its group as its description.
  let groupLabelId: string | undefined

  /** Select the step at `index` because the person asked for it. */
  const pick = (index: number) => {
    const id = steps[index].id
    if (id === selected.value) return
    selected.value = id
    if (!visited.value.includes(id)) visited.value = [...visited.value, id]
    onSelect?.(id)
  }

  /** Focus the tab at `index`, keep it in the row's view, and select it. */
  const moveTo = (index: number) => {
    const tab = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[index]
    tab?.focus()
    tab?.scrollIntoView({ block: "nearest", inline: "nearest" })
    pick(index)
  }

  const handleKeyDown = (event: KeyboardEvent, index: number) => {
    const rtl = isRightToLeft(event.currentTarget as Element)
    const next = nextStepIndex(event.key, index, steps.length, rtl)
    if (next === undefined) return
    event.preventDefault()
    moveTo(next)
  }

  return (
    <div
      class={join(
        "grid min-w-0 gap-6 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] lg:items-start",
        className,
      )}
    >
      <div role="tablist" aria-label={label} ref={listRef} class={listClass}>
        {steps.map((step, index) => {
          const isSelected = index === selectedIndex
          const startsGroup = step.group !== undefined && step.group !== steps[index - 1]?.group
          if (startsGroup) groupLabelId = `${step.id}-group`
          if (step.group === undefined) groupLabelId = undefined
          return [
            startsGroup && (
              <div
                key={`${step.id}-group`}
                id={`${step.id}-group`}
                role="none"
                aria-hidden="true"
                class={groupClass}
              >
                {step.group}
              </div>
            ),
            <button
              key={step.id}
              type="button"
              role="tab"
              id={tabId(step.id)}
              aria-selected={isSelected}
              aria-controls={panelId(step.id)}
              aria-describedby={groupLabelId}
              tabindex={isSelected ? 0 : -1}
              class={join(tabBase, isSelected ? tabSelected : tabIdle)}
              onClick={(event) => {
                event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })
                pick(index)
              }}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              {numbered && <span aria-hidden="true" class={numberClass}>{index + 1}</span>}
              {step.label}
            </button>,
          ]
        })}
      </div>
      {
        /*
         * From 1024 px a phone stays 16 rem wide, so it never towers over the column of tabs, and its
         * caption, text and button keep to the same centred column, aligned with the phone.
         */
      }
      <div
        class={join(
          "flex min-w-0 flex-col gap-4",
          frame === "phone" && "lg:mx-auto lg:w-full lg:max-w-64",
        )}
      >
        <div class="flex flex-col gap-2">
          {
            // Below 1024 px the row of tabs has no group labels, so the selected step's group shows
            // here. The tab already names it as its description, so this copy is hidden from
            // assistive tech; a step with no group keeps the line, empty, so the frame never moves.
            grouped && (
              <p
                aria-hidden="true"
                class="text-xs font-medium text-muted lg:hidden"
                data-screen-tour-group=""
              >
                {current.group ?? "\u00a0"}
              </p>
            )
          }
          <FrameChrome variant={frame} title={browserUrl}>
            <div class="grid">
              {/* The tallest step's shape from the start, so no step grows the frame. */}
              <svg
                aria-hidden="true"
                viewBox={`0 0 ${tallest.width} ${tallest.height}`}
                class="invisible block h-auto w-full [grid-area:1/1]"
              />
              {steps.map((step, index) => {
                if (!visited.value.includes(step.id)) return null
                const isSelected = index === selectedIndex
                return (
                  <img
                    key={step.id}
                    src={step.image.src}
                    srcset={step.image.srcset}
                    sizes={step.image.sizes}
                    alt={step.image.alt}
                    width={step.image.width}
                    height={step.image.height}
                    decoding="async"
                    loading={index === 0 && lazy ? "lazy" : undefined}
                    fetchpriority={index === 0 ? fetchPriority : undefined}
                    data-screen-tour-image={step.id}
                    class={join("block h-auto w-full", layer, isSelected ? shown : gone)}
                  />
                )
              })}
            </div>
          </FrameChrome>
        </div>
        <div class={panelStack}>
          {steps.map((step, index) => {
            const isSelected = index === selectedIndex
            return (
              <div
                key={step.id}
                role="tabpanel"
                id={panelId(step.id)}
                aria-labelledby={tabId(step.id)}
                // Once hydrated, a panel that is not selected leaves the Tab order, so a Tab during
                // its fade-out never lands on it and then drops to the page.
                tabindex={isHydrated && !isSelected ? -1 : 0}
                class={join(panelClass, layer, isSelected ? shown : join(leaving, panelGone))}
              >
                <p class="text-sm text-muted">{step.image.alt}</p>
                {step.text !== undefined && <p class="text-base text-foreground">{step.text}</p>}
              </div>
            )
          })}
        </div>
        <a
          href={current.image.src}
          class={buttonClassesJoined(
            "secondary",
            "md",
            join("min-h-11 self-start sm:min-h-9", viewFullSizeClass),
          )}
          data-screen-tour-full-size=""
          onClick={(event) => {
            event.preventDefault()
            lightboxOpen.value = true
          }}
        >
          {viewFullSizeLabel}
        </a>
      </div>
      <Lightbox
        images={steps.map((step) => ({ src: step.image.src, alt: step.image.alt }))}
        index={selectedIndex}
        open={lightboxOpen.value}
        onClose={() => {
          lightboxOpen.value = false
        }}
        onIndexChange={pick}
        closeLabel={closeLabel}
        previousLabel={previousLabel}
        nextLabel={nextLabel}
        counterLabel={counterLabel}
      />
    </div>
  )
}
