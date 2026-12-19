/**
 * The demo stage of a card. On a right-to-left guide (`?dir=rtl`) the components in it speak
 * Arabic: the `ui`, `charts`, `system` and `crud` catalogs come through `I18nContext`, and the
 * stage carries `lang="ar"` so the theme loads its Arabic face. The guide's own text keeps the
 * page's `lang="en"`.
 */

import { createTranslator, type Translator } from "@spy4x/platform/universal/i18n"
import { useSignal } from "@preact/signals"
import { I18nContext } from "@spy4x/preact-ui"
import chartsEn from "@spy4x/preact-charts/i18n/en"
import chartsAr from "@spy4x/preact-charts/i18n/ar"
import uiEn from "@spy4x/preact-ui/i18n/en"
import uiAr from "@spy4x/preact-ui/i18n/ar"
import systemEn from "@spy4x/preact-system/i18n/en"
import systemAr from "@spy4x/preact-system/i18n/ar"
import crudEn from "@spy4x/preact-crud/i18n/en"
import crudAr from "@spy4x/preact-crud/i18n/ar"
import type { ComponentChildren, JSX } from "preact"
import { useContext, useEffect } from "preact/hooks"

let arabic: Translator<string> | undefined

/** The `ui`, `charts`, `system` and `crud` translator for Arabic, made once. */
function arabicTranslator(): Translator<string> {
  arabic ??= createTranslator({
    language: "ar",
    catalogs: [
      { source: uiEn, translation: uiAr },
      { source: chartsEn, translation: chartsAr },
      { source: systemEn, translation: systemAr },
      { source: crudEn, translation: crudAr },
    ],
  })
  return arabic
}

/**
 * The `data-card-part="demo"` div. It starts English, as the server drew it, and switches to
 * Arabic after hydration when the page is right to left, so hydration meets the markup it expects.
 * Only the context value changes, so the demo is never remounted.
 */
export function ArabicStage(
  { class: className, children }: { class: string; children: ComponentChildren },
): JSX.Element {
  const parent = useContext(I18nContext)
  const rtl = useSignal(false)
  useEffect(() => {
    rtl.value = document.documentElement.dir === "rtl"
  }, [])
  return (
    <I18nContext.Provider value={rtl.value ? arabicTranslator() : parent}>
      <div data-card-part="demo" lang={rtl.value ? "ar" : undefined} class={className}>
        {children}
      </div>
    </I18nContext.Provider>
  )
}
