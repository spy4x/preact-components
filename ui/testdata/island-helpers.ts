// An island that imports only plain helpers from modules whose components merge classes through `cn`
// (`island-bundle.test.ts`). `app-shell` exports no helper, so its module is imported alone; it
// brings `language-picker` with it.
import "@spy4x/preact-system/app-shell"
import { railFocusRing } from "@spy4x/preact-system/rail"
import { matchesAccept } from "@spy4x/preact-ui/file-input"
import { pageRange } from "@spy4x/preact-ui/pagination"

console.log(railFocusRing, matchesAccept, pageRange(1, 9))
