/**
 * Props their component declares and no guide card names yet: no props row, snippet or demo writes
 * them. They predate the check in `registry-props.test.ts`, which fails on any prop missing here and
 * on any listed prop a card now names, so this list only shrinks. Emptying it is #1976.
 *
 * @module
 */

/** Each unnamed prop as `Component.prop`, sorted. */
export const KNOWN_UNNAMED_PROPS: readonly string[] = [
  "Checkbox.labelClass",
  "Cluster.as",
  "CommandPalette.filter",
  "ConfirmDialog.closeOnBackdrop",
  "ConfirmDialog.titleId",
  "CopyBlock.copiedForMs",
  "CopyButton.hotkeyHint",
  "CopyButton.onClick",
  "DashboardGrid.minStatWidth",
  "DataTable.captionHidden",
  "FilterBar.label",
  "Grid.as",
  "InputButton.iconMarginClass",
  "InputButton.wrapperClass",
  "KanbanBoard.headingLevel",
  "LeafletMap.label",
  "LeafletMap.onLoadError",
  "MoneyDisplay.colorNegative",
  "OnboardingChecklist.actionVariant",
  "OnboardingChecklist.headingLevel",
  "PageAction.hotkeyHint",
  "Page.as",
  "PlanCard.locale",
  "PricingTable.locale",
  "Progress.showValue",
  "PushSettings.sent",
  "Radio.labelClass",
  "ShortcutsDialog.apple",
  "ShortcutsDialog.defaultGroup",
  "SwatchChips.hideLegend",
  "SwatchChips.hint",
  "SwatchChips.legendClass",
  "SwatchChips.optionsClass",
  "Table.rowProps",
  "ThemePreview.inputAttributes",
  "ThemeToggle.hotkeyHint",
  "ToggleChips.color",
  "ToggleChips.label",
  "Tooltip.label",
  "WidgetCard.headingLevel",
  "WidgetCard.href",
  "WidgetCard.navigate",
  "WidgetCard.skeletonDelay",
  "ZoomableImages.label",
]
