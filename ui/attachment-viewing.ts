/**
 * What `AttachmentList`'s lightbox shows. Internal: not an entry point, so it changes without a
 * major.
 * @module
 */

/**
 * The position in `images` of the image the lightbox views, found by its id so a change to the
 * list while it is open never moves it to another image. `null` when nothing is viewed or that
 * image is no longer among `images`: removed, or no longer a ready image with a `src`.
 *
 * @param images The images the lightbox pages through, `attachmentImages(items)`.
 * @param viewing The id of the viewed image, or `null` while the lightbox is closed.
 */
export function viewedIndex(
  images: readonly { id: string }[],
  viewing: string | null,
): number | null {
  if (viewing === null) return null
  const index = images.findIndex((image) => image.id === viewing)
  return index < 0 ? null : index
}
