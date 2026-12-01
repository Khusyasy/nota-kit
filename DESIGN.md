# receipt-kit design

How receipt-kit looks and talks, for the demo site, docs, and the default look of `<receipt-capture>`. The demo page is Tailwind v4, with tokens in the `@theme` block in `apps/demo/app.css`.

## Idea

**The proof is a test the visitor runs.** Download the model, turn on airplane mode, photograph or drop a receipt, and inspect the JSON and arithmetic checks. Every claim on the page can be checked on the page.

**Made by a person.** The look comes from the author's own site (khusyasy.my.id) with dark navy, a soft blue glow in the top-left corner, a sticky left column, and a row of icon links.

## Colour

Dark only, on purpose. Navy ground `#161b24`, ink `#e8edf3`, muted `#9aa5b4`, link and brand blue `#579be8`. Default `--rcp-accent` and `--rcp-ok` both use `#579be8`, `warn` amber `#f59e0b` flags fields in `perlu_dicek` that fail arithmetic checks.

## Type

**IBM Plex Sans** (variable, OFL) for body text and UI labels, and **IBM Plex Mono** (OFL) for code blocks, itemized amounts, and JSON output.

## Layout and components

- Wide screens use a sticky left column (name, headline, menu, install command, icons) with content on the right. Phones place a short header and the demo first.
- `<receipt-capture>` locks `--rcp-ratio` to `3 / 4` portrait when the camera stream is landscape, using `object-fit` contain so tall receipts stay framed cleanly.
- Icons are used for actions and links, each with a label for screen readers. Text appears where an icon would be ambiguous, such as language switches and code tabs.
- The demo page styles `<receipt-capture>` with Tailwind classes, CSS variables, `::part`, and `data-state` as a reference for developers.

## Voice

Indonesian first (`Anda` where a pronoun is needed, mostly direct imperatives without one), English as a switch.
- Every sentence carries something checkable, such as a number, an action, or a limit.
- No marketing adjectives (mudah, canggih, akurat, andal, aman, solusi, inovatif).
- Developer terms stay as developers say them (browser, offline, npm, JSON), one language per line.
- Show the weak numbers too, and state what dataset they were measured on.
- Sentence case, no exclamation marks, no summary closers.
- No em or en dashes, no semicolons, and no colons inside prose sentences. Ranges use a hyphen (2-7 detik).
