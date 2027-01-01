# NetNewsWire theme format

Read this when changing theme structure, metadata, scripts, or resources.

The one root-level `<Name>.nnwtheme` directory is the release bundle. It contains
exactly `Info.plist`, `template.html`, `stylesheet.css`, and optional license or notice
files. NetNewsWire does not serve arbitrary bundle-local assets: do not add fonts,
images, media, or references to them. Small demonstrated assets may use data URLs.

`Info.plist` requires non-empty `ThemeIdentifier`, `Name`, `CreatorHomePage`, and
`CreatorName`, plus an integer `Version`. `Name` and the bundle stem match exactly,
including spaces and capitalization. `CreatorHomePage` is an absolute HTTP(S) URL.
The identifier and bundle name stay stable after the first release.

`Name` and the bundle stem have to match because NetNewsWire shows both: 7.5 lists a
theme by its `Name`, while earlier releases, and the prompt that asks to install it, use
the bundle's name. Don't use the name of a theme that comes with NetNewsWire: Appanoose,
Biblioteca, Default, Evergreen, Gray, Hyperlegible, NewsFax, Plum, Promenade, Sepia, Tiqoe
Dark, or Verdana Revival. NetNewsWire shows its own theme and hides the installed one.
`init` refuses those names, and `check` warns about them.

The release ZIP can be at most 10 MB (10,000,000 bytes). NetNewsWire refuses to download
a larger one, so `check` reports it as an error. Only large data URLs come near that.

Two optional string keys fill in Finder's Get Info window, and NetNewsWire ignores
both. `CFBundleShortVersionString` is the Version row, and `NSHumanReadableCopyright`
is the Copyright row. Finder's window ignores `CFBundleGetInfoString`, which
`nnw-theme` 2.6.0 wrote; `bump` moves it to `CFBundleShortVersionString`. `init` writes both. `bump` keeps the
version current and adds a missing copyright from `CreatorName` and the current year.

Two optional Boolean keys change the article view. With `grayscaleIcon` set to
`<true/>`, NetNewsWire 7.3b8 and later show the feed icon or author avatar in
`avatar_src` in grayscale; article images stay in color. The template and CSS don't
change, and older releases ignore the key. Spell it exactly, with a lowercase `g`:
NetNewsWire can't load a theme whose `grayscaleIcon` is a string or a number, which
`check` reports as an error, and it ignores `GrayscaleIcon`, which `check` warns
about. Previews make the icon gray the same way. Readers can also turn on Grayscale
icons in NetNewsWire's settings, so a theme's icon can be gray even without the key.

A second one, `showLinkTooltips`, is covered under Link tooltips. `check` treats a wrong
type or a misspelling of it the same way.

NetNewsWire performs two single-pass substitutions. First, article values replace
macros in `template.html`; then that body and combined core/theme CSS enter a platform
page skeleton. Unknown macros remain literal, and substituted values are not scanned
again. Common template macros are visible in the starter markup and synthetic
fixtures.

Article text scales through a different mechanism on each platform, and a theme must
honor both. On macOS the app substitutes `text_size_class` in `template.html` with one
of `smallText`, `mediumText`, `largeText`, `xLargeText`, or `xxLargeText`, and the
theme's CSS supplies the sizes. An unset preference means `mediumText`, which previews
use; it meant `largeText` before NetNewsWire 7.5b5, so look right at both.
On iOS and iPadOS the app leaves `text_size_class` unsubstituted and replaces the
`font-size` macro in the stylesheet with the reader's Dynamic Type body size instead.
NetNewsWire emits the capital-L `xLargeText` and `xxLargeText` while its bundled themes
select the lowercase spellings, so define both.

Neither rule needs a platform query. A macOS render leaves the `font-size` macro
literal, exactly as the app does, so that declaration is invalid there and is dropped;
the size classes are inert on iOS, where the app never sets one. Do not reach for
`@supports (-webkit-touch-callout: none)` even though NetNewsWire's own stylesheet
uses it: no desktop WebKit implements that property, so every preview resolves the iOS
branch as false and platform-conditional CSS is checked the wrong way round. Do not
write macro names in double brackets inside comments either, because substitution
rewrites those too: a body containing `-->`, as every Reddit post does, closes the
comment early and shows the rest of it as text. `check` fails on them. NetNewsWire's stylesheet also sets `font: -apple-system-body` at
`:root`; a theme with its own typography should not, because that shorthand resets
`font-family` and `line-height`.

## Feed icon

`avatar_src` is the feed's icon or the author's avatar. Give its image the id
`nnwImageIcon`, and keep it out of any link:

```html
<img id="nnwImageIcon" class="nnw-nozoom" src="[[avatar_src]]" alt="">
<a href="[[feed_link]]">[[feed_link_title]]</a>
```

NetNewsWire finds the image by that id. When the icon isn't downloaded yet, it shows a
placeholder and swaps in the real one later. On iOS it also makes the icon a button that
opens Feed Info, and a link around it would open on the same tap. The `nnw-nozoom` class
keeps the icon out of the tap-to-zoom that iOS gives other images. `check` warns when the
id is missing or the icon is in a link. A theme that doesn't show the icon needs none of
this.

## External link

`external_link` is the page a link post points to. It's empty when the article has none, or
when it's the same as `preferred_link`, and then so are the other external link macros.
`external_link_label` is NetNewsWire's own text, "Link:" in English. For the link's text,
`external_link_stripped` is the whole link without `https://`. `external_link_host` is just
the host, such as `example.com`, and needs NetNewsWire 7.5b7. Older releases show that macro
as text, and `template7.3.html` doesn't avoid it, because 7.3 and 7.4 read that file too.
`check` warns about it in either template, and fails when it shows as text in the
older-NetNewsWire cases, which render `template.html`. Use `external_link_stripped` in a
theme that supports those releases.

A fixture sets only `external_link`. Previews make the other three macros from it, as
NetNewsWire does, and ignore a fixture's own values for them.

## Link tooltips

With `showLinkTooltips` set to `<true/>` in `Info.plist`, NetNewsWire 7.5b7 and later for
Mac show a hovered link's URL in a tooltip next to the link, and the status bar and link
overlay stop showing it. Older releases and iOS ignore the key. The tooltip has light and
dark looks of its own, so the key is all a theme needs. To change them, set any of these
in `:root`, and again inside `@media (prefers-color-scheme: dark)` for a different value
there:

- `--link-tooltip-host-color`: the host's text color.
- `--link-tooltip-color`: the text color of the rest of the URL.
- `--link-tooltip-background`: a color or gradient.
- `--link-tooltip-edge-color`: the thin outline.
- `--link-tooltip-shadow`: a `box-shadow` value.

For the font, padding, or corners, style `.nnw-link-tooltip` and, inside it,
`.nnw-link-tooltip-host`. Leave `position`, `top`, `left`, `max-width`, `opacity`,
`visibility`, and `transition` alone, since NetNewsWire uses them. Hover over a link in a
Mac preview to see the tooltip; screenshots don't show it.

## Enclosures

NetNewsWire shows an article's enclosures (RSS `<enclosure>` and Media RSS items) as
players and images. A template places them with the `enclosures` macro; one without it
gets them appended after the body, inside the body container, and its body is then
wrapped in an extra `<div>` (so the enclosures escape any tag the body leaves open).
That wrapper changes the body's children: a theme whose selectors rely on
`.articleBody > …` should place the macro itself. NetNewsWire tests for the literal
macro text anywhere in `template.html`, comments included.

The markup is fixed and carries no inline styles:

```html
<div class="nnw-enclosures">
  <div class="nnw-enclosure nnw-enclosure-image"><img src="…" alt="" width="…" height="…"></div>
  <div class="nnw-enclosure nnw-enclosure-audio"><audio controls preload="none" src="…"></audio>
    <div class="nnw-enclosure-caption">Title · 1:54:09 · 54.9 MB</div></div>
  <div class="nnw-enclosure nnw-enclosure-video"><video controls preload="metadata" playsinline …></video></div>
  <div class="nnw-enclosure nnw-enclosure-video"><iframe src="https://www.youtube-nocookie.com/embed/…" …></iframe></div>
</div>
```

Images and video carry the feed's `width` and `height` when it gives both; a caption
appears only when there is text for it. The audio caption joins the title (else the
file name, linked to the audio file), duration, and size with ` · `, so a theme that
styles caption text should style a link in it too. A YouTube channel enclosure becomes
the iframe player. Enclosures already in the body are skipped, including a resized,
scaled, `_thumb` or `_preview`, or `@2x` copy at another URL, the still of a YouTube
video the body embeds, or a Substack cover image when the body has its own top image.
A site's placeholder image, which stands in for an article with none of its own, is
never shown. Documents are never shown. A video uses the article's image, else its
thumbnail, as its poster. When the article's image is a `_2x` or `@2x` copy of a body
image, as xkcd's is, that body image gets it as its `srcset`.

A template without `primary_media`, and a short untitled post, gets the article's image
as the first image enclosure unless the body already shows it, even beside other
enclosures or a video that uses it as its poster. The thumbnail is not shown there:
only `primary_media` uses it as an image.

NetNewsWire releases before enclosure support leave the macro as literal text in
every article, so a theme that places it should hide its container when it holds no
enclosures, for example `<div class="my-enclosures">[[enclosures]]</div>` with
`.my-enclosures:not(:has(.nnw-enclosures)) { display: none; }`. `check` renders the
article fixture that way too and fails if the text shows. With enclosures in a
fixture, `check` also fails an enclosure image, player, or video that is hidden,
leaves the window, or is drawn out of its shape, an audio player too narrow to seek,
and an illegible caption.

## Primary media

The `primary_media` macro places the article's main media, usually above the body: a
video with the article image as its poster, else audio with the article image above
it, else the article image. The image is the article's own, else the first image
enclosure, else the thumbnail, unless it's Blogger's 72-pixel crop. An image
enclosure that's a resized copy of the article's image stands in for it. Media already
in the body is left out, and whatever appears here is left out of the enclosures. A short untitled post, such as a Mastodon
post, keeps its images in the enclosures, after the text. With nothing to show the
macro is empty.

```html
<div class="nnw-primary-media">
  <div class="nnw-primary-image"><img src="…" alt="…" title="…" width="…" height="…">
    <div class="nnw-primary-image-caption">The image's title</div></div>
  <div class="nnw-enclosure nnw-enclosure-audio">…</div>
</div>
```

The video and audio blocks are the enclosures' markup. The caption appears only when
the image has a title that differs from the article's. `core.css` adds margins and
`height: auto`. `check` applies the enclosure rules here too.

NetNewsWire before 7.3b6 leaves the macro as text, as with `enclosures`. Either hide its
container, `.my-media:not(:has(.nnw-primary-media)) { display: none; }`, or put the
macro only in `template7.3.html`: NetNewsWire 7.3 reads that file instead of
`template.html` when a theme ships one, and older releases ignore it, so `template.html`
can stay free of new macros at the cost of keeping two templates in step. `check`
renders `template7.3.html` when it exists, and its older-NetNewsWire cases render
`template.html` with both macros left as text.

## Pinned NetNewsWire

The renderer pins NetNewsWire 7.5b7 for Mac (`mac-7.5b7`, commit
`4da5915b9f0dc1b65fe2a9736346c2f797596956`), whose rendering files iOS 7.5 shares.
Enclosure support starts with 7.3b3, 7.3b4 keeps the footnote popover inside the
article column, 7.3b6 adds `primary_media` and `template7.3.html`, 7.3b8 adds
`grayscaleIcon`, and 7.3b9 links an untitled audio caption's file name. In 7.4b2,
`core.css` hides an `.articleTitle` whose link is empty, so an untitled article leaves
no gap where its title would be, and the footnote popover gets 1em corners and fades
and settles in. A closing popover carries `is-closing` while it fades out; newsfoot
removes it when the opacity transition ends, or after 300 ms. 7.4b6 takes `auto` out of
an image's `sizes`, which WordPress adds to lazy-loaded images and WebKit drew at the
wrong height. 7.4b5 leaves the feed's images out of Reader View when the web page has
its own; previews don't show Reader View. 7.5b6 draws an SVG in a link or button as a
1.25em icon, with the class `nnw-icon`, when it has no width or height; keeps other SVGs in
the body inside the column; removes an image's inline `transform`; and hides more of the
sharing links that feeds include. 7.5b6 also has fixes for NASA's and Scripting News's
feeds, which previews leave out. 7.5b7 adds link tooltips and `external_link_host`. The
renderer uses
upstream `core.css`, macOS and iOS page skeletons, and `main.js`, `main_mac.js`, `main_ios.js`, and `newsfoot.js`.
These files ship inside the `nnw-theme` package, verified by SHA-256, so previews work
offline. iPhone and iPad share the iOS skeleton. WebKit native
color-scheme emulation controls light/dark captures; CSS is not rewritten.

## Scripts and resources

Inline scripts in `template.html` are supported. External scripts and stylesheets are
rejected. Remote theme-owned fonts, images, audio, or video require an explicit local
warning override and are still blocked during checks. The article must remain useful
when Article JavaScript is off; those smoke renders remove theme inline scripts while
retaining NetNewsWire’s injected scripts.
