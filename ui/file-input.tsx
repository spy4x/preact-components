import { cn } from "@spy4x/preact-cn"
import { join } from "@spy4x/preact-cn/join"
import { IconImage, IconXMark } from "@spy4x/preact-icons"
import { type Signal, useSignal } from "@preact/signals"
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { formatBytes } from "@spy4x/platform/universal/format-number"
import { Button, type ButtonVariant } from "./button.tsx"
import { translate, useT } from "./i18n.tsx"
import { TOUCH_TARGET } from "./touch-target.ts"
import { isolate } from "./bdi.tsx"
import { classifyFiles, matchesAccept, resolveLabels } from "./file-input-internals.ts"
import { FieldError } from "./field-error.tsx"
import { fieldErrorClass, fieldHintClass } from "./field-internals.ts"
import { useFocusAfterRemoval } from "./use-focus-after-removal.ts"

export { matchesAccept }

/**
 * One file a {@link FileInput} refused, and why.
 *
 * `reason` is one of the two checks the component itself runs — `maxSize` and `accept` — never a
 * server-side rejection, which arrives through the app's own upload flow and has nothing to do
 * with this component.
 */
export interface FileRejection {
  file: File
  /**
   * `"too-many"` is the third reason: a caller without `multiple` who drops (or otherwise hands
   * in) more than one file at once. The native picker already limits a click-driven choice to one,
   * so this reason only ever fires from a drop.
   */
  reason: "too-large" | "wrong-type" | "too-many"
}

/**
 * Every user-visible string of {@link FileInput} that is not `label`, `hint` or `error` — those
 * three already take `ComponentChildren`/`string` directly, the same as every other field in this
 * package. The four here are functions rather than plain strings because each one has to name a
 * file (or, for `tooLarge`, a size) inside a sentence whose shape is a translator's business, not
 * this component's — the same reason `Pagination`'s `pageLabel` is a function instead of a string
 * with a placeholder to find-and-replace.
 */
export interface FileInputLabels {
  /** Visible text inside the drop zone. Defaults to `"Choose files"`. */
  browse?: string
  /** Visible text next to `browse`. Defaults to `"or drag and drop"`. */
  dropHint?: string
  /** Accessible name of one chosen file's remove button, given its name. */
  removeFile?: (name: string) => string
  /** Refusal text for a file over `maxSize`, given its name and the limit in bytes. */
  tooLarge?: (name: string, maxSize: number) => string
  /** Refusal text for a file `accept` does not match, given its name. */
  wrongType?: (name: string) => string
  /** Refusal text for an extra file beyond one, when `multiple` is not set, given its name. */
  tooMany?: (name: string) => string
}

export interface FileInputProps {
  /**
   * `id` of the native `<input type="file">`. Required and **not generated** — `Field`'s and
   * `ToggleField`'s own convention — so a caller can point a test or a `<label for>` at it. With
   * `appearance="button"` it is the button's id, and the input's is `${id}-input`.
   */
  id: string
  /**
   * `"zone"` (the default) draws the drop zone and keeps the chosen files in a list of its own.
   * `"button"` draws one `Button` that opens the file chooser and keeps no list: each choice goes
   * to `onFiles` (the accepted files of that choice, only when there are any) and `onReject`, and
   * the input is emptied so the same file can be chosen again. The button's text is `label`, else
   * `labels.browse`. Inside a `Field`, `id` is the button's, so `Field`'s label names the button
   * and the button still shows its own text. `name`, `hint`, `error`, `required` and `previews` do
   * nothing in this mode, and it shows no refusal text: the caller words refusals from `onReject`.
   */
  appearance?: "zone" | "button"
  /** The button's variant with `appearance="button"`. Defaults to `"secondary"`. */
  buttonVariant?: ButtonVariant
  /** With `appearance="button"`, marks the button busy (`Button`'s `busy`), so it opens nothing. */
  busy?: boolean
  /** With `appearance="button"`, the button's text while `busy`, such as `"Uploading…"`. */
  busyLabel?: ComponentChildren
  /**
   * `name` of the native input, so a plain form post carries the chosen files under this key. Only
   * with `appearance="zone"`: button mode empties its input after each choice, so it posts no file.
   */
  name?: string
  /**
   * What the browser's own file chooser offers, and what a drop or a programmatic selection is
   * checked against — extensions (`.png`), MIME types (`image/png`) and MIME wildcards
   * (`image/*`), comma-separated, matched the way `<input accept>` itself is documented to match.
   * Omitted or empty accepts everything.
   */
  accept?: string
  /**
   * Allows more than one file. Without it, a drop that carries more than one file keeps the first
   * accepted one and refuses the rest with reason `"too-many"` — the native picker already limits
   * a click-driven choice to one, so only a drop can offer more than the single slot allows.
   */
  multiple?: boolean
  /** Largest accepted file size, in bytes. Omitted accepts any size. */
  maxSize?: number
  /**
   * Visible label text, above the drop zone; with `appearance="button"`, the button's text.
   * Nested inside `Field`, `Field` supplies the association and this may be left out. Standalone,
   * it is the input's only accessible name — pass one, or the control reaches assistive tech with
   * none. For a zone, wrap `FileInput` in `Field` instead and pass `label` to `Field`.
   */
  label?: ComponentChildren
  /**
   * Helper text under the file list.
   *
   * @deprecated Wrap `FileInput` in `Field` and pass `hint` to `Field`. Removed in the next major.
   */
  hint?: ComponentChildren
  /**
   * Message to show under the control. Empty, `null` or `undefined` renders nothing and wires
   * nothing — the same rule `Field` and `ToggleField` use.
   *
   * @deprecated Wrap `FileInput` in `Field` and pass `error` to `Field`. Removed in the next major.
   */
  error?: string | null
  /** Adds `required` on the input and a `*` after the label. */
  required?: boolean
  /** Dims the label and disables the input, the drop zone and every remove button. */
  disabled?: boolean
  /**
   * Renders a small `URL.createObjectURL` preview next to an image file. Defaults to `true`. An
   * image the browser cannot decode, such as HEIC outside Safari or a damaged file, shows an image
   * icon instead of a broken image. Every preview is revoked the moment its file leaves the list,
   * and every remaining one is revoked on unmount — see {@link FileInput}'s own doc.
   */
  previews?: boolean
  /**
   * Called with the full accepted file list after a selection, a drop, a removal, or a form reset
   * (when the list was non-empty).
   */
  onFiles?: (files: File[]) => void
  /** Called with what a selection or a drop refused, and why. Not called when nothing was refused. */
  onReject?: (reasons: FileRejection[]) => void
  /** Every other user-visible string. English defaults, one override each. */
  labels?: FileInputLabels
  /** Extra utilities on the wrapper. */
  class?: string
  /**
   * Extra ids to describe the input by, alongside the ones this component wires itself. This is
   * exactly the slot `Field`'s element-child clone fills when `FileInput` is nested inside one:
   * `<Field id={id} label="Attachments" hint="…" error={error}><FileInput id={id} /></Field>`
   * clones `id` and `aria-describedby` onto `FileInput`, and this component folds the incoming
   * value in alongside its own rejection-region id rather than replacing it — see this component's
   * own doc for the nested form.
   */
  "aria-describedby"?: string
  /**
   * Set by `Field`'s element-child clone when it carries an error — the same prop a plain `<input>`
   * gets from `Field`, added here so `FileInput` reads it too rather than only computing its own
   * from a local `error` prop that, nested inside `Field`, is never passed. Either source marking
   * it invalid is enough: this component's own `error` prop still works standalone. `Field` clones
   * this on as the JS boolean `true` (not the string `"true"`), so the type accepts either — a
   * caller writing JSX by hand tends to write the string.
   */
  "aria-invalid"?: boolean | string
}

const dropZoneBase = join(
  "flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed",
  "border-control px-6 py-8 text-center transition-colors",
  // The native input is clipped to 1px (`sr-only`), so its own `:focus-visible` paints nothing a
  // sighted keyboard user can see. `has-[:focus-visible]` reads that state off the descendant input
  // and rings the visible zone instead — the same ring every other focusable control in this
  // package uses, moved from the (invisible) input onto the box that stands in for it.
  "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus",
  "has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-focus",
)
const dropZoneInteractive = "cursor-pointer hover:border-strong"
const dropZoneDragging = "border-info bg-info-soft"
const dropZoneDisabled = "cursor-not-allowed opacity-50"

/**
 * File picker built on a real `<input type="file">`, with a drop zone and a keyboard/screen-reader
 * story the input already has for free.
 *
 * **The input is visually hidden with `sr-only`, never `display: none`.** `sr-only` clips it to a
 * 1px box rather than removing it from layout or the accessibility tree, which is what keeps it
 * reachable by Tab and activatable with a real Space or Enter press — a `display: none` input drops
 * out of the tab order entirely. The visible drop zone is a plain `<div>` around it, not a second
 * `<label>`: `for={id}` on the one label this component renders (from `label`) is the only explicit
 * association, so there is exactly one accessible name to reason about, the same guarantee `Field`
 * asserts for every other control in this package. Clicking the drop zone forwards to the input
 * through a ref (`inputRef.current.click()`) rather than relying on a second `<label>`'s implicit
 * association; the guard against the click having landed on the input itself stops that forward from
 * re-opening a chooser the browser already opened on its own.
 *
 * **A drop sets the real input's `files`.** `Input.dispatchDragEvent`-style drops (and a real mouse
 * drag) call `handleDrop`, which reads `event.dataTransfer.files` and writes the accepted result back
 * onto the input through a fresh `DataTransfer` — the one documented way to set a file input's
 * `FileList` from script. A rejected file is left out of that `DataTransfer`, so a plain `<form>`
 * post never carries it even though nothing here touches the network.
 *
 * **`accept` is checked the way the browser checks it**: an extension (`.png`) compared against the
 * file's name, a bare MIME type (`image/png`) compared against `file.type`, and a MIME wildcard
 * (`image/*`) compared against `file.type`'s first half — see `matchesAccept`, exported for its own
 * tests. `maxSize` is a plain byte comparison. Either refusal is pushed onto `onReject` and rendered
 * into a `role="status"` paragraph that exists — empty — on every render, so a screen reader already
 * has something to listen to before the first refusal ever happens; the same live-region-exists-
 * first shape `EnhancedForm`'s announcement uses, and for the same reason: setting a live region's
 * text for the first time, on the same render it appears, is not guaranteed to be read.
 *
 * **Without `multiple`, an extra file is a refusal, not a silent drop.** A click-driven choice
 * cannot offer more than one file when `multiple` is absent — the browser's own picker enforces
 * that — but a drop can still carry several. The first accepted file keeps its slot; every other
 * accepted file is refused with reason `"too-many"`, through the same `onReject` and the same live
 * region every other refusal uses, rather than disappearing with nothing for a caller or a screen
 * reader to notice.
 *
 * **Previews.** Every image file in the list gets a `URL.createObjectURL` thumbnail, tracked in a
 * `Map` kept in a ref (mutating it does not itself re-render, so an effect that changes it also
 * bumps a counter signal to force the repaint the new URL needs). The same effect revokes a preview
 * the instant its file is no longer in the list, and an unmount effect revokes every preview still
 * outstanding — both are what `URL.revokeObjectURL` is for, and both are counted by mutation in
 * this component's `pages/checks/ui/file-input.ts` proof, since neither can be seen in a
 * render-to-string test.
 * A preview the browser cannot decode gives way to an image icon. Previews exist only in the
 * browser, so no server-rendered one can fail before hydration.
 *
 * **Removing a file keeps focus in the list.** Each file's remove button is a 44 px target. After
 * a removal through it, focus moves to the next file's remove button, else the previous file's,
 * else the file input itself (`useFocusAfterRemoval`). A new choice that replaces files moves
 * nothing.
 *
 * **Works inside `Field`.** The native `<input type="file">` is a labelable element, so `Field`'s
 * ordinary element-child clone works unmodified:
 *
 * ```tsx
 * <Field id={id} label="Attachments" hint="Up to 2 MB each" error={error}>
 *   <FileInput id={id} accept="image/*" onFiles={(files) => …} />
 * </Field>
 * ```
 *
 * Omit `label`, `hint` and `error` on `FileInput` itself when nesting it this way — `Field` already
 * renders the one visible label the association needs, and this component would otherwise render a
 * second one describing the same control. `Field`'s clone hands `FileInput` its own `id` (already
 * the same value) and an `aria-describedby` built from `Field`'s own hint and error ids; this
 * component reads that through its `"aria-describedby"` prop and folds it in alongside its own
 * rejection-region id, rather than letting either replace the other, so the region a screen reader
 * hears a refusal in is never left off the input's description just because `Field` is the one
 * naming it. `Field`'s clone also adds `aria-invalid="true"` while its own `error` is set; this
 * component reads that through its `"aria-invalid"` prop too, since nested inside `Field` its own
 * local `error` prop is never passed and so would never mark the input invalid on its own. A caller
 * using `FileInput` standalone never passes either prop, and nothing here changes for it.
 *
 * **A button instead of a zone.** `appearance="button"` draws a plain `Button` that opens the same
 * chooser and runs the same {@link classifyFiles} checks, for a caller that keeps the files itself:
 * an attachment list that uploads each choice at once, or a profile picture's "Change". It keeps
 * no list, so every choice reaches `onFiles` alone, and the input is emptied after each one.
 *
 * **Pre-hydration and reset.** On mount, any files already on the native input (chosen before
 * hydration) go through the same checks and callbacks as a normal choice — zone mode syncs
 * `input.files`, while button mode empties `input.value` instead; in zone mode, an enclosing form's
 * `reset` event clears the list, cancels any pending refusal announcement and calls `onFiles([])`
 * when the list was non-empty.
 *
 * `document`, `File`, `DataTransfer` and `URL` are only touched inside effects and event handlers,
 * so the component still server-renders with an empty file list and an empty live region.
 */
export function FileInput(
  {
    id,
    appearance = "zone",
    buttonVariant = "secondary",
    busy,
    busyLabel,
    name,
    accept,
    multiple,
    maxSize,
    label,
    hint,
    error,
    required,
    disabled,
    previews = true,
    onFiles,
    onReject,
    labels = {},
    class: className,
    "aria-describedby": callerDescribedBy,
    "aria-invalid": callerInvalid,
  }: FileInputProps,
): JSX.Element {
  const files = useSignal<File[]>([])
  const dragging = useSignal(false)
  const rejectionMessage = useSignal("")
  const inputRef = useRef<HTMLInputElement>(null)
  const previewUrls = useRef<Map<File, string>>(new Map())
  // Preview URLs the browser could not decode; each one is revoked with its file like any other.
  const failedPreviews = useSignal<ReadonlySet<string>>(new Set())
  const rejectionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const previewVersion = useSignal(0)
  const list = useRef<HTMLUListElement>(null)
  // The key of the file a remove button just took out, so only that removal moves focus.
  const removing = useSignal<string | null>(null)
  const onFilesRef = useRef(onFiles)
  onFilesRef.current = onFiles

  // The list is not drawn without files, so the input takes focus when the last one goes.
  useFocusAfterRemoval(list, files.value.map(fileKey), removing.value, {
    fallback: () => inputRef.current,
  })
  // Cleared once the move is done, so removing the same file again after choosing it moves focus.
  useEffect(() => {
    if (removing.value !== null) removing.value = null
  }, [removing.value])

  // Creates a preview for every image newly in `files`, revokes one for every file that left it.
  // `previews={false}` leaves the map empty, so nothing here creates a URL to revoke either.
  useEffect(() => {
    const current = files.value
    const map = previewUrls.current
    let changed = false
    if (previews) {
      for (const file of current) {
        if (!map.has(file) && file.type.startsWith("image/")) {
          map.set(file, URL.createObjectURL(file))
          changed = true
        }
      }
    }
    for (const [file, url] of [...map]) {
      if (!current.includes(file)) {
        URL.revokeObjectURL(url)
        map.delete(file)
        changed = true
      }
    }
    if (changed) previewVersion.value = previewVersion.peek() + 1
  }, [files.value, previews])

  // Revokes whatever is still outstanding when the component leaves the page — the instance the
  // effect above closed over at mount would otherwise miss anything created after that.
  useEffect(() => {
    return () => {
      for (const url of previewUrls.current.values()) URL.revokeObjectURL(url)
      previewUrls.current.clear()
      if (rejectionTimer.current !== undefined) clearTimeout(rejectionTimer.current)
    }
  }, [])

  const message = typeof error === "string" && error.length > 0 ? error : undefined
  const errorId = message === undefined ? undefined : `${id}-error`
  const hintId = hint === undefined || hint === null || hint === false ? undefined : `${id}-hint`
  const rejectionId = `${id}-rejection`
  const describedBy = [errorId, hintId, rejectionId, callerDescribedBy].filter(Boolean).join(" ") ||
    undefined
  const invalid = message !== undefined || callerInvalid === true || callerInvalid === "true"
    ? "true"
    : undefined

  const translator = useT()
  const resolvedBrowse = labels.browse ?? translate(translator, "FileInput.browse", "Choose files")
  const resolvedDropHint = labels.dropHint ??
    translate(translator, "FileInput.dropHint", "or drag and drop")
  const {
    removeFile: removeFileLabel,
    tooLarge: tooLargeLabel,
    wrongType: wrongTypeLabel,
    tooMany: tooManyLabel,
  } = resolveLabels(labels, translator)

  const clearRejection = () => {
    if (rejectionTimer.current !== undefined) {
      clearTimeout(rejectionTimer.current)
      rejectionTimer.current = undefined
    }
    rejectionMessage.value = ""
  }

  const announceRejection = (text: string) => {
    // Cleared, then set on the next tick, so a second refusal with the exact same text is a real
    // DOM mutation and not a silent no-op a screen reader never hears.
    clearRejection()
    rejectionTimer.current = setTimeout(() => {
      rejectionMessage.value = text
      rejectionTimer.current = undefined
    }, 0)
  }

  const syncInputFiles = (list: File[]) => {
    const input = inputRef.current
    if (input === null) return
    const transfer = new DataTransfer()
    for (const file of list) transfer.items.add(file)
    input.files = transfer.files
  }

  const handleButtonChoice = (input: HTMLInputElement | null, selected: File[]) => {
    // Emptied so choosing the same file again, after a refusal or a failed upload, still fires
    // `change`: this mode keeps no list, so the input holds nothing worth keeping.
    if (input !== null) input.value = ""
    const { accepted, rejected } = classifyFiles(selected, { accept, maxSize, multiple })
    if (accepted.length > 0) onFiles?.(accepted)
    if (rejected.length > 0) onReject?.(rejected)
  }

  const handleFiles = (selected: File[]) => {
    const current = files.peek()
    const { accepted: keep, rejected } = classifyFiles(selected, { accept, maxSize, multiple })

    // Without `multiple`, a batch that accepts nothing new (every file in it refused) leaves the
    // file already chosen in place rather than clearing it — the browser has already swapped the
    // native input's own `.files` for the refused selection by the time this runs, so `files`
    // itself is the only place the earlier file still exists; `syncInputFiles` below writes it
    // back onto the input.
    const next = multiple ? dedupeFiles([...current, ...keep]) : keep.length > 0 ? keep : current
    files.value = next
    syncInputFiles(next)
    onFiles?.(next)

    if (rejected.length > 0) {
      const text = rejected.map((rejection) =>
        rejection.reason === "too-large"
          ? tooLargeLabel(isolate(rejection.file.name), maxSize ?? 0)
          : rejection.reason === "wrong-type"
          ? wrongTypeLabel(isolate(rejection.file.name))
          : tooManyLabel(isolate(rejection.file.name))
      ).join(" ")
      announceRejection(text)
      onReject?.(rejected)
    } else {
      clearRejection()
    }
  }

  // Preact keeps files chosen before hydration and fires no `change` for them.
  useEffect(() => {
    const input = inputRef.current
    const early = input?.files ? Array.from(input.files) : []
    if (early.length === 0) return
    if (appearance === "button") {
      handleButtonChoice(input, early)
      return
    }
    handleFiles(early)
  }, [])

  // Clears the zone's list and stale refusal when its enclosing form resets; the browser itself
  // empties `input.files` after the event unless another listener prevents default.
  useEffect(() => {
    if (appearance !== "zone") return
    const form = inputRef.current?.form
    if (!form) return
    const handleReset = (event: Event) => {
      if (event.defaultPrevented) return
      clearRejection()
      if (files.peek().length > 0) {
        files.value = []
        onFilesRef.current?.([])
      }
    }
    form.addEventListener("reset", handleReset)
    return () => form.removeEventListener("reset", handleReset)
  }, [appearance])

  const removeFile = (file: File) => {
    const next = files.peek().filter((candidate) => candidate !== file)
    // Set with `files`, so the row leaves in the render that names the removal.
    removing.value = fileKey(file)
    files.value = next
    syncInputFiles(next)
    onFiles?.(next)
  }

  const handleChange = (event: JSX.TargetedEvent<HTMLInputElement>) => {
    const selected = event.currentTarget.files ? Array.from(event.currentTarget.files) : []
    handleFiles(selected)
  }

  const handleDrop = (event: JSX.TargetedDragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragging.value = false
    if (disabled) return
    const dropped = event.dataTransfer ? Array.from(event.dataTransfer.files) : []
    if (dropped.length > 0) handleFiles(dropped)
  }

  const handleZoneClick = (event: JSX.TargetedMouseEvent<HTMLDivElement>) => {
    if (disabled || event.target === inputRef.current) return
    inputRef.current?.click()
  }

  if (appearance === "button") {
    const handleChoice = (event: JSX.TargetedEvent<HTMLInputElement>) => {
      const input = event.currentTarget
      const selected = input.files ? Array.from(input.files) : []
      handleButtonChoice(input, selected)
    }
    return (
      <>
        <Button
          id={id}
          type="button"
          variant={buttonVariant}
          disabled={disabled}
          busy={busy}
          busyLabel={busyLabel}
          class={className === undefined ? TOUCH_TARGET : `${TOUCH_TARGET} ${className}`}
          aria-describedby={callerDescribedBy}
          aria-invalid={callerInvalid === true || callerInvalid === "true" ? "true" : undefined}
          data-e2e="file-input-button"
          onClick={() => inputRef.current?.click()}
        >
          {label ?? resolvedBrowse}
        </Button>
        {
          /* `hidden`, not `sr-only`: the button is the one control a person reaches, and a hidden
            file input still opens its chooser from `click()`. */
        }
        <input
          ref={inputRef}
          type="file"
          id={`${id}-input`}
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          hidden
          tabIndex={-1}
          onChange={handleChoice}
        />
      </>
    )
  }

  return (
    <div class={className}>
      {label !== undefined && label !== null && (
        <label for={id} class={cn("pc-label", disabled && "opacity-50")}>
          {label}
          {required && <span aria-hidden="true" class="ms-1 text-danger">*</span>}
        </label>
      )}
      <div
        data-e2e="file-input-zone"
        // A disabled drop zone is dimmed as a whole; this tells assistive technology, and a
        // contrast scan, that its text is inactive and not merely faint.
        aria-disabled={disabled ? "true" : undefined}
        class={cn(
          dropZoneBase,
          disabled ? dropZoneDisabled : dropZoneInteractive,
          dragging.value && !disabled && dropZoneDragging,
          "mt-2",
        )}
        onClick={handleZoneClick}
        onDragEnter={(event) => {
          event.preventDefault()
          if (!disabled) dragging.value = true
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          event.preventDefault()
          const next = event.relatedTarget as Node | null
          if (next !== null && event.currentTarget.contains(next)) return
          dragging.value = false
        }}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          type="file"
          id={id}
          name={name}
          accept={accept}
          multiple={multiple}
          required={required}
          disabled={disabled}
          class="sr-only"
          aria-describedby={describedBy}
          aria-invalid={invalid}
          onChange={handleChange}
        />
        <UploadIcon />
        <span class="text-sm font-medium text-foreground">{resolvedBrowse}</span>
        <span class="text-xs text-muted">{resolvedDropHint}</span>
      </div>
      {files.value.length > 0 && (
        <ul ref={list} class="mt-3 space-y-2">
          {files.value.map((file) => (
            <li
              key={fileKey(file)}
              class="flex items-center gap-3 rounded-md border border-subtle py-1 ps-3 pe-1"
            >
              {previews && previewVersion.value >= 0 && previewUrls.current.has(file) && (
                <Preview
                  src={previewUrls.current.get(file) ?? ""}
                  failed={failedPreviews}
                />
              )}
              <span class="min-w-0 flex-1 truncate text-sm text-foreground">
                {file.name}
              </span>
              <span class="shrink-0 text-xs text-muted">
                {formatBytes(file.size, translator.language)}
              </span>
              <button
                type="button"
                class="inline-flex size-11 shrink-0 items-center justify-center rounded text-placeholder hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus disabled:pointer-events-none disabled:opacity-50"
                aria-label={removeFileLabel(file.name)}
                disabled={disabled}
                onClick={() => removeFile(file)}
              >
                <IconXMark class="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p
        id={rejectionId}
        role="status"
        aria-live="polite"
        class={rejectionMessage.value.length > 0 ? fieldErrorClass : undefined}
      >
        {rejectionMessage.value}
      </p>
      <FieldError id={errorId} message={message} />
      {hintId !== undefined && <p id={hintId} class={fieldHintClass}>{hint}</p>}
    </div>
  )
}

/**
 * `file.name` plus `file.size` and `file.lastModified` — the closest thing a browser `File` has to
 * an identity, used as this component's list key and as {@link dedupeFiles}'s dedupe key. Two
 * distinct files can share a name; they cannot share all three.
 */
function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`
}

/** Drops a later file whose {@link fileKey} repeats an earlier one, keeping the first occurrence. */
function dedupeFiles(files: File[]): File[] {
  const seen = new Set<string>()
  const result: File[] = []
  for (const file of files) {
    const key = fileKey(file)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(file)
  }
  return result
}

/**
 * One file's 40 px preview. An image the browser cannot decode (HEIC outside Safari, a damaged
 * file) adds its URL to `failed` and gives way to an image icon, so the row never shows a broken
 * image. The failure belongs to that URL alone, so a new preview gets its own try.
 */
function Preview({ src, failed }: { src: string; failed: Signal<ReadonlySet<string>> }) {
  if (failed.value.has(src)) {
    return (
      <span
        data-e2e="file-input-icon"
        class="flex size-10 shrink-0 items-center justify-center rounded bg-hover text-muted"
      >
        <IconImage class="size-5" aria-hidden="true" />
      </span>
    )
  }
  return (
    <img
      src={src}
      alt=""
      class="size-10 shrink-0 rounded object-cover"
      onError={() => failed.value = new Set(failed.value).add(src)}
    />
  )
}

function UploadIcon(): JSX.Element {
  return (
    <svg
      class="size-6 shrink-0 text-placeholder"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 16V4m0 0-4 4m4-4 4 4" />
      <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  )
}
