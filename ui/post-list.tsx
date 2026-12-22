import { join } from "@spy4x/preact-cn/join"
import { Fragment, type JSX } from "preact"
import { useFormat } from "./format.tsx"
import { useLabels } from "./i18n.tsx"

/** One post of a {@link PostList}. */
export interface PostListItem {
  /** Where the title links to. */
  href: string
  /** The post's title, the row's link text. */
  title: string
  /** One or two sentences, cut to two lines. Left out, the row has no description. */
  description?: string
  /**
   * The day the post went live, as an ISO 8601 instant or date. Shown in UTC, so every reader sees
   * one day.
   */
  publishedAt: string
  /** The reading time in whole minutes. Left out, the row shows the date alone. */
  readMinutes?: number
  /**
   * More plain-text entries for the muted line, after the reading time (or the date when there is
   * none), each after a ` · `, such as `["For founders", "With video"]`. They are in the page's
   * language, like the date, so pass them translated. No links, so a row stays one Tab stop. Left
   * out or empty, the line shows the date and the reading time alone.
   */
  meta?: readonly string[]
  /**
   * The language of the title and the description, such as `"en"` for an English post on an
   * Arabic page, so a screen reader reads them in that language's voice. The date and the reading
   * time stay in the page's language. Left out, both are in the page's language.
   */
  lang?: string
  /**
   * The direction of the title and the description. Defaults to `"auto"` when `lang` is given, so
   * an English title keeps its punctuation at its end on a right-to-left page, and to the page's
   * direction otherwise.
   */
  dir?: "ltr" | "rtl" | "auto"
  /**
   * The post's cover, beside the text once the list is at least 576 px (36 rem) wide and above it
   * in a narrower list. Left out, the row is text only.
   */
  image?: PostListImage
}

/**
 * The cover of a {@link PostListItem}. It has no `alt`: the title already names the row, so the
 * picture is decorative and drawn with `alt=""`.
 */
export interface PostListImage {
  /** The image, shown whole in the shape its `width` and `height` give, never cropped. */
  src: string
  /** Its intrinsic width, so the row keeps its size while the image loads. */
  width: number
  /** Its intrinsic height. */
  height: number
  /** Other sizes of the image, as an `<img srcset>`. */
  srcset?: string
  /**
   * The `<img sizes>` that goes with `srcset`, such as
   * `"(min-width: 640px) 224px, calc(100vw - 32px)"`. `sizes` reads the screen, not the list, so
   * the caller picks it for where its list sits.
   */
  sizes?: string
}

/** The words a {@link PostList} shows. */
export interface PostListLabels {
  /** The reading time. Default: `"6 min read"`. */
  readTime: (minutes: number) => string
}

/** The English words {@link PostList} shows when the caller passes none. */
export const POST_LIST_LABELS: PostListLabels = {
  readTime: (minutes) => `${minutes} min read`,
}

/** Props of {@link PostList}. */
export interface PostListProps {
  /**
   * The posts, newest first. An empty list renders nothing, so the caller draws its own empty
   * state.
   */
  posts: readonly PostListItem[]
  /** Level of each title's heading, `<h2>` to `<h4>`. Defaults to `2`. */
  headingLevel?: 2 | 3 | 4
  /** The list's accessible name, such as `"Read next"`. Left out, the list has none. */
  label?: string
  /** The words shown; see {@link POST_LIST_LABELS}. */
  labels?: Partial<PostListLabels>
  /**
   * The list is on the first screen: the first row's cover loads with `loading="eager"` and
   * `fetchpriority="high"`. Every other cover loads with `loading="lazy"`. Defaults to `false`.
   */
  eagerFirst?: boolean
  /** Utilities on the list. */
  class?: string
}

/**
 * The title link: the whole row is its target, through a stretched `::after`. The row has no side
 * padding, so the `::after` reaches 8 px past each side to keep the focus ring off the text. The
 * list needs 10 px of room on each side, or a box with `overflow: hidden` clips the ring.
 */
const LINK =
  "rounded-sm text-foreground underline-offset-4 hover:underline focus-visible:outline-hidden " +
  "after:absolute after:inset-y-0 after:-inset-x-2 after:rounded-primary " +
  "focus-visible:after:ring-2 focus-visible:after:ring-focus"

/**
 * A row with a cover: the cover on top in a narrow list, beside the text once the list itself is
 * at least 576 px (36 rem) wide, so a narrow column on a wide screen still stacks.
 */
const ROW_WITH_IMAGE =
  "relative flex flex-col gap-4 border-b border-subtle py-6 @xl:flex-row @xl:items-start @xl:gap-6"

/**
 * A cover's frame: full width in a narrow list, 224 px wide beside the text once the list is at
 * least 576 px wide. The height follows the image's own `width` and `height`, so a cover of any
 * shape shows whole.
 */
const IMAGE = "order-first h-auto w-full rounded-card border border-subtle bg-surface " +
  "@xl:order-none @xl:w-56 @xl:shrink-0"

/**
 * A list of articles, as a blog's index or its "Read next": per row the day it went live, its
 * reading time and any extra entries in one muted line, the title as a link, a description cut to
 * two lines, and an optional cover in its own shape, uncropped: full width above the text in a
 * narrow list, 224 px wide beside it once the list is at least 576 px wide.
 *
 * Plain markup and CSS, so it works on a server-rendered page with no JavaScript. The whole row
 * takes the click, while a screen reader hears one link per post, named by its title. The date is
 * a `<time datetime>` in the formatter of the nearest `FormatContext`, read in UTC. The muted line
 * breaks only between its entries, each kept whole with the dot before it, so no line ends on a
 * dot.
 *
 * @param props The posts and options, see {@link PostListProps}.
 */
export function PostList(
  { posts, headingLevel = 2, label, labels, eagerFirst = false, class: className }: PostListProps,
): JSX.Element | null {
  const format = useFormat().utc()
  if (posts.length === 0) return null
  const words = useLabels("PostList", POST_LIST_LABELS, labels, { readTime: ["minutes"] })
  const Heading = `h${headingLevel}` as const
  return (
    <ul
      aria-label={label}
      class={join("@container border-t border-subtle", className)}
      data-e2e="post-list"
    >
      {posts.map((post, index) => {
        // Only the post's own words take its language; the line about it is the page's.
        const own = { lang: post.lang, dir: post.dir ?? (post.lang ? "auto" : undefined) }
        const text = (
          <>
            <p class="text-sm text-muted tabular-nums">
              <time dateTime={post.publishedAt} class="whitespace-nowrap">
                {format.date(post.publishedAt)}
              </time>
              {[
                ...(post.readMinutes === undefined ? [] : [words.readTime(post.readMinutes)]),
                ...(post.meta ?? []),
              ].map((entry, index) => (
                // The space before the span is the line's only break point: none inside an entry.
                <Fragment key={index}>
                  {" "}
                  <span class="whitespace-nowrap">· {entry}</span>
                </Fragment>
              ))}
            </p>
            <Heading class="mt-1 text-lg font-semibold text-balance sm:text-xl">
              <a href={post.href} class={LINK} {...own}>{post.title}</a>
            </Heading>
            {post.description && (
              <p
                class="mt-1 line-clamp-2 text-base text-muted text-pretty [text-align:match-parent]"
                {...own}
              >
                {post.description}
              </p>
            )}
          </>
        )
        if (!post.image) {
          return <li key={post.href} class="relative border-b border-subtle py-6">{text}</li>
        }
        const eager = eagerFirst && index === 0
        // The stretched title link covers the picture too, so a click on it opens the post.
        return (
          <li key={post.href} class={ROW_WITH_IMAGE}>
            <div class="min-w-0 flex-1">{text}</div>
            <img
              src={post.image.src}
              srcset={post.image.srcset}
              sizes={post.image.sizes}
              width={post.image.width}
              height={post.image.height}
              alt=""
              loading={eager ? "eager" : "lazy"}
              fetchpriority={eager ? "high" : undefined}
              decoding="async"
              class={IMAGE}
            />
          </li>
        )
      })}
    </ul>
  )
}
