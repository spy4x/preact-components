/**
 * Playwright specs for `ui/` components, on the guide's UI page: one file per component under
 * `e2e/ui/`, named after it. `verify --component=<file>` runs one file's specs.
 */
import type { Spec } from "./runner.ts"
import { specs as dialogRow } from "./ui/dialog-row.spec.ts"
import { specs as filterBar } from "./ui/filter-bar.spec.ts"
import { specs as dropdown } from "./ui/dropdown.spec.ts"
import { specs as dashboard } from "./ui/dashboard.spec.ts"
import { specs as explorable } from "./ui/explorable.spec.ts"
import { specs as video } from "./ui/video.spec.ts"
import { specs as button } from "./ui/button.spec.ts"
import { specs as card } from "./ui/card.spec.ts"
import { specs as modal } from "./ui/modal.spec.ts"
import { specs as lostInput } from "./ui/lost-input.spec.ts"
import { specs as passwordInput } from "./ui/password-input.spec.ts"
import { specs as currencyField } from "./ui/currency-field.spec.ts"
import { specs as moneyInput } from "./ui/money-input.spec.ts"
import { specs as zoomableImages } from "./ui/zoomable-images.spec.ts"
import { specs as lightbox } from "./ui/lightbox.spec.ts"
import { specs as comparisonTable } from "./ui/comparison-table.spec.ts"
import { specs as resendButton } from "./ui/resend-button.spec.ts"
import { specs as errorSummary } from "./ui/error-summary.spec.ts"
import { specs as notice } from "./ui/notice.spec.ts"
import { specs as toggleField } from "./ui/toggle-field.spec.ts"
import { specs as virtualList } from "./ui/virtual-list.spec.ts"
import { specs as toggleSwitch } from "./ui/toggle-switch.spec.ts"
import { specs as copyBlock } from "./ui/copy-block.spec.ts"
import { specs as prose } from "./ui/prose.spec.ts"
import { specs as markdownText } from "./ui/markdown-text.spec.ts"
import { specs as checklist } from "./ui/checklist.spec.ts"
import { specs as pageHeader } from "./ui/page-header.spec.ts"
import { specs as forwardRef } from "./ui/forward-ref.spec.ts"
import { specs as field } from "./ui/field.spec.ts"
import { specs as onOffButtons } from "./ui/on-off-buttons.spec.ts"
import { specs as loading } from "./ui/loading.spec.ts"
import { specs as unsavedGuard } from "./ui/unsaved-guard.spec.ts"
import { specs as tagInput } from "./ui/tag-input.spec.ts"
import { specs as toggleChips } from "./ui/toggle-chips.spec.ts"
import { specs as pagination } from "./ui/pagination.spec.ts"
import { specs as linkChips } from "./ui/link-chips.spec.ts"
import { specs as menuEscape } from "./ui/menu-escape.spec.ts"
import { specs as radio } from "./ui/radio.spec.ts"
import { specs as radioChips } from "./ui/radio-chips.spec.ts"
import { specs as subscribeForm } from "./ui/subscribe-form.spec.ts"
import { specs as sortableList } from "./ui/sortable-list.spec.ts"
import { specs as languagePicker } from "./ui/language-picker.spec.ts"
import { specs as colorField } from "./ui/color-field.spec.ts"
import { specs as iconPicker } from "./ui/icon-picker.spec.ts"
import { specs as comboboxGroup } from "./ui/combobox-group.spec.ts"
import { specs as themePreview } from "./ui/theme-preview.spec.ts"
import { specs as quickAdd } from "./ui/quick-add.spec.ts"
import { specs as confirmDialog } from "./ui/confirm-dialog.spec.ts"
import { specs as decisionCard } from "./ui/decision-card.spec.ts"
import { specs as dock } from "./ui/dock.spec.ts"
import { specs as removal } from "./ui/removal.spec.ts"
import { specs as focusHook } from "./ui/focus-hook.spec.ts"
import { specs as toastr } from "./ui/toastr.spec.ts"
import { specs as coachmark } from "./ui/coachmark.spec.ts"
import { specs as onboardingChecklist } from "./ui/onboarding-checklist.spec.ts"
import { specs as marketingBlocks } from "./ui/marketing-blocks.spec.ts"
import { specs as faqList } from "./ui/faq-list.spec.ts"
import { specs as pageHero } from "./ui/page-hero.spec.ts"
import { specs as blogBlocks } from "./ui/blog-blocks.spec.ts"
import { specs as docsBlocks } from "./ui/docs-blocks.spec.ts"
import { specs as onThisPage } from "./ui/on-this-page.spec.ts"
import { specs as breadcrumbs } from "./ui/breadcrumbs.spec.ts"
import { specs as storefront } from "./ui/storefront.spec.ts"
import { specs as file } from "./ui/file.spec.ts"
import { specs as statusMark } from "./ui/status-mark.spec.ts"
import { specs as elapsed } from "./ui/elapsed.spec.ts"
import { specs as timeline } from "./ui/timeline.spec.ts"
import { specs as rowCursor } from "./ui/row-cursor.spec.ts"
import { specs as screenTour } from "./ui/screen-tour.spec.ts"
import { specs as avatar } from "./ui/avatar.spec.ts"
import { specs as kbd } from "./ui/kbd.spec.ts"
import { specs as commandPalette } from "./ui/command-palette.spec.ts"
import { specs as siteSearch } from "./ui/site-search.spec.ts"
import { specs as tabsAndTable } from "./ui/tabs-and-table.spec.ts"
import { specs as dataTable } from "./ui/data-table.spec.ts"
import { specs as table } from "./ui/table.spec.ts"
import { specs as tabs } from "./ui/tabs.spec.ts"
import { specs as feedback } from "./ui/feedback.spec.ts"
import { specs as kanbanBoard } from "./ui/kanban-board.spec.ts"
import { specs as combobox } from "./ui/combobox.spec.ts"
import { specs as dismiss } from "./ui/dismiss.spec.ts"
import { specs as smallFixes } from "./ui/small-fixes.spec.ts"
import { specs as segmentedControl } from "./ui/segmented-control.spec.ts"
import { specs as settingRow } from "./ui/setting-row.spec.ts"
import { specs as rightToLeft } from "./ui/right-to-left.spec.ts"
import { specs as periodStepper } from "./ui/period-stepper.spec.ts"
import { specs as numberStepper } from "./ui/number-stepper.spec.ts"
import { specs as usageMeter } from "./ui/usage-meter.spec.ts"
import { specs as dateRangePicker } from "./ui/date-range-picker.spec.ts"
import { specs as inlineEdit } from "./ui/inline-edit.spec.ts"
import { specs as copyButton } from "./ui/copy-button.spec.ts"
import { specs as helpPopover } from "./ui/help-popover.spec.ts"
import { specs as hoverCard } from "./ui/hover-card.spec.ts"
import { specs as tooltip } from "./ui/tooltip.spec.ts"
import { specs as enhancedForm } from "./ui/enhanced-form.spec.ts"
import { specs as keyshortcuts } from "./ui/keyshortcuts.spec.ts"
import { specs as planCard } from "./ui/plan-card.spec.ts"
import { specs as pricingTable } from "./ui/pricing-table.spec.ts"
import { specs as imageGallery } from "./ui/image-gallery.spec.ts"
import { specs as checkbox } from "./ui/checkbox.spec.ts"
import { specs as turnstile } from "./ui/turnstile.spec.ts"
import { specs as tour } from "./ui/tour.spec.ts"

/** Each file's specs, by its name under `e2e/ui/` without `.spec.ts`. */
export const specsByFile: Readonly<Record<string, readonly Spec[]>> = {
  "dialog-row": dialogRow,
  keyshortcuts,
  "filter-bar": filterBar,
  dropdown,
  dashboard,
  explorable,
  video,
  button,
  card,
  modal,
  "lost-input": lostInput,
  "password-input": passwordInput,
  "currency-field": currencyField,
  "money-input": moneyInput,
  "zoomable-images": zoomableImages,
  lightbox,
  "comparison-table": comparisonTable,
  "resend-button": resendButton,
  "error-summary": errorSummary,
  notice,
  "toggle-field": toggleField,
  "virtual-list": virtualList,
  "toggle-switch": toggleSwitch,
  "copy-block": copyBlock,
  prose,
  "markdown-text": markdownText,
  checklist,
  "page-header": pageHeader,
  "forward-ref": forwardRef,
  field,
  "on-off-buttons": onOffButtons,
  loading,
  "unsaved-guard": unsavedGuard,
  "tag-input": tagInput,
  "toggle-chips": toggleChips,
  pagination,
  "link-chips": linkChips,
  "menu-escape": menuEscape,
  radio,
  "radio-chips": radioChips,
  "subscribe-form": subscribeForm,
  "sortable-list": sortableList,
  "language-picker": languagePicker,
  "color-field": colorField,
  "icon-picker": iconPicker,
  "combobox-group": comboboxGroup,
  "theme-preview": themePreview,
  "quick-add": quickAdd,
  "confirm-dialog": confirmDialog,
  "decision-card": decisionCard,
  dock,
  removal,
  "focus-hook": focusHook,
  toastr,
  coachmark,
  "onboarding-checklist": onboardingChecklist,
  "marketing-blocks": marketingBlocks,
  "faq-list": faqList,
  "page-hero": pageHero,
  "blog-blocks": blogBlocks,
  "docs-blocks": docsBlocks,
  "on-this-page": onThisPage,
  breadcrumbs,
  storefront,
  file,
  "screen-tour": screenTour,
  avatar,
  kbd,
  "command-palette": commandPalette,
  "site-search": siteSearch,
  "tabs-and-table": tabsAndTable,
  "data-table": dataTable,
  table,
  tabs,
  feedback,
  "kanban-board": kanbanBoard,
  combobox,
  dismiss,
  "small-fixes": smallFixes,
  "segmented-control": segmentedControl,
  "setting-row": settingRow,
  "right-to-left": rightToLeft,
  "period-stepper": periodStepper,
  "number-stepper": numberStepper,
  "usage-meter": usageMeter,
  "date-range-picker": dateRangePicker,
  "inline-edit": inlineEdit,
  "copy-button": copyButton,
  "help-popover": helpPopover,
  "hover-card": hoverCard,
  tooltip,
  "status-mark": statusMark,
  elapsed,
  timeline,
  "row-cursor": rowCursor,
  "enhanced-form": enhancedForm,
  "plan-card": planCard,
  "pricing-table": pricingTable,
  "image-gallery": imageGallery,
  checkbox,
  turnstile,
  tour,
}

export const specs: readonly Spec[] = Object.values(specsByFile).flat()
