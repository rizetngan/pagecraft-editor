# Changelog

## 1.14.27 · Faster conversation outline navigation

- Show the conversation index without preloading the complete native history. Load older pages only until the exact selected message is available; preserve sequential request pacing and reuse the loaded history in the current document.
- Wait for the live native list when the metadata index arrives before ChatGPT has mounted message rows.
- Highlight an already visible exact message without an unnecessary native jump. For eligible targets, use measured native geometry and target mutation/resize observation to verify a shorter stability window; retain conservative validation for dynamic, long, corrected or newly loaded content.
- Preserve the original conversation, editor/export features, draft protection and existing extension permissions. No mirror reader or additional dependencies.
- Verified in two real conversations with 198 and 243 entries: 20/20 exact original-message jumps, including distant and initially unloaded targets; no observed post-reveal displacement during 5-second checks. Complete indexes appeared in 5.3 and 6.9 seconds without whole-history preparation; six eligible loaded jumps took 1.6–3.0 seconds, other loaded jumps took about 4.7–7.7 seconds. Very old unloaded targets still depend on native pagination (74–108 seconds in these tests).
- Automated regression: 344 passed, 0 failed, 65 skipped due to optional fixtures/browser dependencies.

## 1.14.26 · Repair navigation initialization after install or update

- Inject the MAIN-world navigation bridge before the isolated UI in already-open ChatGPT tabs when the extension is installed or updated.
- Recover a missing bridge only during read-only preflight, bound to the exact active top-level document; do not repeat any timed-out navigation operation.
- Reach the verified native scroll container’s start to expose ChatGPT’s history-loading boundary, instead of relying only on the first virtual row’s estimated position. Confirm each batch by its exact IDs.
- Use a versioned bridge protocol so a previously injected host listener cannot handle a new outline’s requests.
- Preserve existing editing, export, directory layout, navigation behavior and extension permissions.
- Regression verification: 342 passed, 0 failed, 65 skipped (optional fixtures/browser dependencies). 20 nonadjacent original-page jumps passed in 198- and 243-entry conversations in the test browser; the reported daily Chrome navigation failure was also retested successfully by the user. Initial history loading and post-arrival stability checks still take time.

## 1.14.25 · Stable conversation outline navigation

- Prepare the original ChatGPT conversation's history once per opened document, using its normal history-loading mechanism; show progress and allow cancellation.
- Locate the exact original message by native ID, recover from virtualized row displacement using the current, measured native key geometry, and reveal the conversation only after the target body is stable. No per-jump document refresh or separate mirrored page.
- Discover the native list through structural nodes only, skipping rendered message contents so very long replies do not exhaust the search limit.
- Preserve prompt/reply filters, directory completeness, original-page editing and export features. Do not interrupt an active draft, editor or generation to prepare older history.
- First-time preparation of a long conversation can take several minutes. Long-conversation acceptance tests included a 198-entry conversation with exceptionally long replies and 10 successful nonadjacent jumps. Measured reveal times after preparation were about 5–10 seconds; actual times depend on ChatGPT's page rendering and network.
- No new extension permissions or dependencies. Automated regression: 331 passed, 0 failed, 65 skipped because optional fixtures were unavailable.

## 1.14.23 · Native message direct navigation

- Use one native ChatGPT message-ID route for standard conversation links, including unloaded history. Verify original visible message identity after navigation and stop on failure instead of repeatedly scrolling.
- Restore the directory filter, search, selection and scroll position using a short-lived per-tab handoff.
- If an unsent input, attachment, editor or ongoing task exists, offer the same native target in a new tab while preserving the original page. No new permissions.

## 1.14.22 · Long conversation navigation

- Allow deep history loading to continue while the indexed message range makes measurable progress, with cancellation and elapsed-time limits.
- Recognize image-only user messages using a unique native message ID, explicit user-unit semantics and visible media. Ignore toolbar icons and ambiguous IDs.
- Normalize forward and reverse native scroll coordinates; existing editor, export, layout and permissions remain unchanged.

## 1.14.21 · Compact installation guide

- The update banner is collapsed by default. Expand it for two short, three-step paths: update in place or clean reinstall.
- The clean reinstall path warns before removal and opens the Extensions page; PageCraft never removes itself.
- Existing download, version verification and reload behavior are unchanged.

## 1.14.20 · Guided ZIP updates

- Click the toolbar refresh icon to check GitHub and download the new official ZIP if available. Automatic checks only show the available version.
- Follow the persistent download guide to locate both the ZIP and the original extension folder, then reload from the popup and verify the running version.
- No auto-replacement, extra software, or new extension permissions.

## 1.14.15 · Editable DOCX and RTF (QA)

- Export the selected ChatGPT messages or the current edited draft as Word (DOCX) or RTF.
- Keep text, headings, tables and supported links editable; include available images as embedded pictures. Browser interactions cannot run in Word or RTF.
- Preserve the existing HTML, Markdown, ZIP, PDF and Obsidian exports and the local HTML copy workflow. No new permissions.

## 1.14.14 · Toolbar update badge (QA)

- Keep the installed version in the popup header until a newer stable GitHub release has an official ZIP.
- Clicking the badge downloads that ZIP; install by replacing files in the same folder and reloading.
- No new permissions or changes to chat, drafts, editing, or export.

## 1.14.13 · Native Chinese interface fonts (QA)

- Prefer the operating system’s Chinese font for PageCraft’s own controls, with locale-aware fallbacks.
- Keep existing text metrics, document content, code editor fonts, and exported typography unchanged.

## 1.14.12 · Keep expanded summaries readable

- Use locale-aware fonts in the expanded outline summary and draw only complete lines at scroll edges.
- Keep the 1.14.11 candidate’s narrow workbench, local HTML and quick-popup layout improvements.
- No changes to the jump engine, export formats or extension permissions.

## 1.14.11 · Narrow layout review candidate

- Separate opening a long outline summary from jumping to its message.
- Use one pane at a time in narrow editing and local HTML views, without changing the wide layouts.
- Keep long file names, search labels and localized quick-popup selections readable.
- Keep all six export options reachable in short workbench windows.

## 1.14.10 · Narrow window layout fixes

- Show a slim scrollbar when the conversation outline overflows. Keep rows readable in short windows and hide the introductory hint after scrolling.
- Keep the message list reachable while editing in narrow side-by-side mode.
- Let narrow local HTML windows switch between preview and editing without covering the document.
- Message jump, export formats and extension permissions are unchanged.

## 1.14.9 · A clearer outline and settings layout

- Use a neutral frosted surface for the conversation outline and compact menus, while keeping large reading and editing surfaces solid.
- Give outline text, message numbers and role labels distinct visual levels, and show the current result count without changing message jumps.
- Group the full settings page by task. Keep all existing controls, and let labels, controls and menus reflow when windows are narrow or zoomed.
- No new extension permissions. Exported content and draft behavior are unchanged.

## 1.14.6 · Reliable jumps in long ChatGPT conversations

- Load older turns in bounded sections until the original question or reply is available, then jump to that exact message.
- Keep the landing stable when ChatGPT expands history or follows the bottom of the page.
- Leave internal progress and tool records out of the directory; ordinary questions and replies remain available.
- No new extension permissions.

## 1.14.1 · Locate the native list in deeply nested project chats

- Find the active turn list from the current app root, including project conversations where mounted message elements are nested too deeply to discover it directly.

## 1.14.0 · Message identity-based outline navigation

- Navigate unmounted turns by exact ID in the native conversation list, not by estimated scroll coordinates. Older pages only load when the known history boundary advances. When the original cannot be reached, offer text preview without claiming a successful jump.

## 1.13.4 · Bound outline retries

- Detect repeating message layouts and stop rather than continuing to seek. Add a Stop button that restores the reading position; repeated clicks on the same pending message do not restart a search.

## 1.13.3 · Stable message jump landing

- Wait for an older message to settle before revealing it. Briefly preserve the exact landing position through late native reflows; manual scrolling immediately takes over.

## 1.13.2 · Load older messages before jumping

- Wait for earlier native conversation pages to arrive, then jump to the exact message. Keep the current tab, draft, and failure recovery.

## 1.13.1 · Instant outline jumps

- Jump directly to the original message. When older turns need to load, intermediate positions are hidden and failed jumps restore the reading position.

## 1.13.0 · 对话目录浮窗 / Conversation outline

- Browse and search prompts and replies in the open ChatGPT conversation, without opening the editor. Select a result to scroll to and briefly highlight the original message.
- Uses the existing conversation reader on demand for older messages and falls back to loaded turns if unavailable. No new extension permissions.

## 1.12.1 · Intelligent UI text editing

- Edit visible numeric nodes and fallback labels/values in Intelligent UI cards, including fields rendered from structured properties.
- Edit text inside clickable elements with Alt-click, or focus it and press Enter. A normal click still runs the original action.
- Edit chart labels and values in Chart data. Use Edit fields beside select/segment controls, input hints and supported formula/image fields. Edits remain in the copy and do not modify the original ChatGPT conversation.
- Embedded apps retain source editing; text drawn into images or a canvas without a text source is not an inline text field.

## 1.12.0 · Switchable HTML export

- Export one HTML file with a light/dark switch from either ChatGPT export menu. The starting theme follows the current draft, and switching keeps the current card and diagram state. Existing formats are unchanged.

## 1.11.0 · Stable preview and batch editing

- Keep the reading position through edits, undo and redo; switch themes without remounting the preview. Deliberate message navigation still scrolls.
- Separate the block formatting handle from the text caret and Chinese IME. Align several selected text blocks in one action.
- Keep each successfully rendered ZIP card image when another retry fails, without reusing outdated content or the wrong palette.
- Center standalone arrows by default, while keeping manual alignment and inline arrows.
- Add and connect nodes in locally edited vector flowcharts when their existing topology is verified. Preserve the original diagram and unrelated paths.

## 1.10.1 · Restore true split view

- Resize ChatGPT’s viewport-sized application shell in split mode so the original transcript and composer stay entirely on the left.
- Preserve the native sidebar state, scroll position and full/collapsed workspace behavior.

## 1.10.0 · Per-diagram vector editing

- Bind preview, edited HTML and print to each diagram’s own block. Identical Mermaid fences no longer share export edits. If the original lacks an unambiguous match, retain the source and render a separate copy.
- Edit supported labels, groups, curves, line endpoints and polygon vertices without replacing the original drawing. Verified flowchart nodes can move with their connected paths while other curves remain unchanged.
- Save editable copies independently, undo moves, and include edited SVG in resource ZIP and Obsidian. Warn before exporting standalone Markdown with visual-only edits.
- No new permissions or remote converters; no changes to local HTML editing. Complex diagrams without a verified connection map offer safe local edits only.

## 1.9.1 · Editable arrows and vector labels

- Edit and align standalone text arrows, including when the card supplies an unwrapped arrow character.
- Click supported SVG labels to change the text or offset it horizontally and vertically. Marked arrow paths can be moved as whole elements without changing their shapes.
- Persist these edits separately from the original card program.

## 1.9.0 · Source-first presentation

- Retain a visible ChatGPT diagram as an offline vector when its message and Mermaid source can be matched. Keep manual edits first; re-render from source when the original cannot be matched or when the export theme changes.
- Keep wide diagrams readable at their original scale inside the preview and HTML export, with a fit-to-width option and paper-specific print sizing.
- Start new drafts in the chat’s appearance. Preserve explicit card spacing, foreground color and layout proportions while keeping readable fallbacks. Local HTML editing is unchanged.

## 1.8.0 · Compare and edit

- Compare the original conversation with the editing preview, drag the divider, expand the editor, or collapse it without discarding the draft. Jump to the source turn explicitly.
- Keep native Mermaid rendering for unedited diagrams. Start supported flowcharts from the original node and junction coordinates, or preview a routed layout with ELK.js.
- Align text separately from its container, apply styles to multiple blocks, and use nearby controls to insert, reorder, and remove supported content blocks.
- Keep edited geometry and appearance across light and dark HTML, PDF, and resource exports.

## 1.6.1 · Brand consistency

- Use PageCraft Editor consistently across installation metadata, browser windows, package documentation and all translated guides.
- Point current help, downloads and project links at the PageCraft repository. Keep upstream attribution and historical versions intact.

## 1.6.0 · PageCraft Editor

- New project name for this maintained fork, with the original MIT attribution and release history preserved.
- Edit local HTML directly in its existing browser tab. Insert and drag document blocks, format text, edit links and images, manage ordinary tables, paste spreadsheet data, and find or replace text.
- Menus stay attached to the selected block, insertion point, image or text. Save an edited copy without overwriting the original.
- Supported structured handbooks map edits back to their embedded data and retain original navigation and folding. Compatible chapters can exchange document blocks.
- ChatGPT selection now separates **Edit** and **Export**. Direct export remains available alongside preview-based editing.


## 1.5.0 - 2026-12-02

### Added
- Visual editing for DIL cards with a component tree, property editing and path-scoped overrides that remain compatible with later DIL source edits.
- Inline editing of exported prose in the live preview; image editing for alt text, captions, width, alignment, replacement, aspect-ratio crop presets and 90-degree rotation.
- AppBlock title and source editing, with refreshed live previews and standalone HTML output.
- Light and dark preview themes, saved with the local draft and synchronized to HTML and PDF exports.
- Interactive conversation.html companion in Markdown ZIP exports so edited DIL cards and AppBlocks are not lost.
- Reuse the same native-demo link decision for the Markdown ZIP and its HTML companion, avoiding duplicate prompts and share requests.
- Localized editor and image controls across all 10 supported languages.

### Changed
- Use one **Select & Export** entry, then **Edit & Export**, with the final format chosen in the workbench.
- Keep the selection sidebar focused on messages; retain loading, error and large-file notices.

### Fixed
- Keep the ChatGPT composer controls clear when the input is empty.
- Synchronize the message list, editor and preview without forcing the editor open.
- Allow cross-paragraph edits and in-place removal of UI blocks without reloading the preview or jumping its scroll position.
- Apply dark styling consistently to preview and exported surfaces.
- Re-render edited DIL and AppBlock content before export instead of reusing stale UI snapshots.
- Preserve nested DIL components when changing text and keep visual overrides scoped to the edited component path.
- Keep image metadata and transformed assets intact across undo/redo and local draft recovery.
- Handle image assets across browser realms when building standalone HTML and previews.

### Preserved
- Existing conversation collection, message selection, Markdown, HTML, PDF and Obsidian export flows.
- Existing interactive DIL and AppBlock runtime, image capture and asset archiving.
- Upstream MIT license and attribution.

## 1.4.0 — 2026-12-02

### Added
- Pre-export editing workbench for selected messages.
- Edit Markdown, code, tables and image references; add, remove and reorder blocks; reorder or remove messages.
- Live HTML preview, undo/redo, per-message restore and local draft recovery through IndexedDB.
- Export edited content to Markdown, Markdown ZIP, interactive HTML, PDF or Obsidian.
- Localized editor interface across all 10 supported languages.

### Fixed
- Keep standalone downward flow arrows centered without changing regular horizontal layouts.
- Synchronize message list, editor and preview by message ID and preserve the reading position after preview refresh.
- Open the editing workbench before every normal export; raw diagnostic export remains separate.
- Prevent long messages with 100+ blocks from collapsing: message rows and editor blocks keep their intrinsic height inside independently scrollable columns.
- Keep undo/redo availability synchronized with typing and prevent an older asynchronous preview from replacing a newer edit.
- Strip internal AppBlock control tokens from plain Markdown exports.

### Preserved
- Existing ChatGPT collection, asset capture, Markdown, HTML, PDF and Obsidian export paths.
- Intelligent UI cards remain intact and interactive in HTML exports; embedded AppBlock code is preserved.
- Upstream MIT license and attribution.
