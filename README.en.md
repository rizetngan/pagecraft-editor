<div align="center">

# PageCraft Editor

**Edit the local HTML page you already have open. Curate and export ChatGPT conversations.**

[简体中文](README.md) · English · [Download](https://github.com/rizetngan/pagecraft-editor/releases/latest)

[繁體中文](docs/readme/README.zh-TW.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md) · [Deutsch](docs/readme/README.de.md) · [Español](docs/readme/README.es.md) · [Français](docs/readme/README.fr.md) · [Português](docs/readme/README.pt-BR.md) · [Русский](docs/readme/README.ru.md)

</div>

![The table-size picker anchored to the current insertion point](docs/media/local-table-grid.png)

*Actual editor UI, using the public sample in this repository.*

## What it does

- **Local HTML:** Edit source-backed content in the original tab. Format text and links, move blocks, insert rows or tables, paste spreadsheet data, replace or resize images, find and replace, and undo or redo. Save an edited copy without overwriting the original.
- **ChatGPT:** Choose messages and export directly, or edit the preview first. Export HTML, Markdown, asset ZIPs, PDF via print, editable Word (DOCX), RTF, or to Obsidian. DOCX and RTF preserve editable text, headings, tables and links; browser-only interactions become static content or an available preview. Supported interactive cards can remain interactive in HTML; other native demos may use screenshots or links.

- **ChatGPT conversation outline:** Search this conversation or filter prompts and replies. Select an entry to reveal and highlight the original message once its position is stable, without opening the editor.

## Conversation outline: usage notes (1.14.27+)

1. Open the conversation outline on the right in a regular ChatGPT conversation or a project conversation.
2. The outline index is shown independently of the native message history. A loaded target can be located directly; an unloaded target loads only the older native pages needed to reach its exact message. Previously loaded history is reused in the same document. Very old unloaded messages can still take tens of seconds or several minutes.
3. Select a prompt or reply. An exact message already visible is highlighted directly; other messages are revealed after native geometry, identity and layout stability checks. Eligible measured targets can be located in about two seconds. Very long replies, dynamic content, corrected positions and newly loaded history retain a more conservative stability check. Actual time depends on ChatGPT rendering and network; unloaded targets are not guaranteed to be instant.
4. Use Stop, close the outline, or choose a different entry to interrupt positioning. Save active edits and finish generation before preparing older history; your composer draft is not overwritten.
5. ChatGPT UI changes, network delays, or a target that cannot be verified may prevent a jump. The extension stops rather than scrolling indefinitely. Reopen or refresh the outline when safe to retry. Shared links and other nonstandard pages may have limited support.

**Tabs already open during an extension update (1.14.26+):** the extension restores a missing navigation module in the original document. No reload is needed for each jump. If browser initialization still fails, save any active edits and refresh the current page once.

This uses the original ChatGPT page, not a separate mirror. No new extension permissions are required.

## Installation

Download `pagecraft-editor-<version>.zip` from the release assets, not GitHub’s Source code ZIP. In desktop Chrome, open `chrome://extensions`, enable Developer mode, and drag the ZIP from your file manager onto the page. Chrome extracts it for you. If the browser does not accept the drop, extract the ZIP and use **Load unpacked** on the folder containing `manifest.json` (in Edge, open `edge://extensions`). If you already have saved drafts, keep your old extension instance until you have backed them up. Enable **Allow access to file URLs** only if you want local HTML editing. Open the HTML file in the browser and select **Edit current HTML** from the toolbar popup. Start with the [public sample](examples/market-notes.html) if useful.

**Free updates (1.14.20 and later):** Click the refresh icon in the toolbar popup to check for and download a new release. After the ZIP downloads, use **Show ZIP in folder** and **Find installed folder**; click the path under **Source** in the extension details. Extract the ZIP, replace the files in the original folder, then return to the popup and choose **Reload**. In 1.14.21 and later, expand **Installation options** after downloading. Choose the recommended in-place update to keep the original settings and drafts, or back them up before choosing a clean reinstall.

Desktop Chrome/Edge only. Script-generated content without a writable source mapping, protected page controls, and complex table structures are not rewritten. See the [privacy policy](PRIVACY.md) and [export formats](docs/export-formats.md).

Maintained by [Rizet Ngan](https://github.com/rizetngan). Built on [letheli710’s MIT-licensed Chat & Intelligent UI Exporter](https://github.com/letheli710/chat-intelligent-ui-exporter). Not affiliated with OpenAI. [License](LICENSE) · [Third-party notices](extension/THIRD_PARTY_NOTICES.md)
