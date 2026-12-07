# Android tablet test build

If a paper is missing from the download list, check the folder shown in the Windows pairing window. The test library and your everyday library can be different folders. Select the correct library, select the paper, and start sharing. The list uses the translated title when available. Find downloaded PDFs under **全部** or **PDF** on the tablet.

The 0.1.2 Android interface reuses EasyRead 1.5.0 library styles, toolbar controls, icons, and answer formatting. On Redmi Pad Pro the interface was checked in landscape, portrait, and a 390 dp wide viewport with the keyboard open. The Playbook chart responded to touch, and the W3C PDF retained a valid leap date after rotating and switching languages. The detailed device results are in [the tablet test record](redmi-tablet-check.md).

Open the companion and the separate EasyRead 1.5.0 Windows reader using the launcher in the Windows test folder. Select the papers to share, generate a QR code, and scan it using the gear button **配对电脑** in the library on the tablet. Both devices need access to the same private network for pairing, downloads, and progress synchronization. The application uses Android 9 or newer with a current system WebView.

Tap a paper title and then **开始阅读** in the details pane. The library supports title and author search, web and PDF filters, and sorting by last read, title, or download time. It restores the search and selection when you return. Download a paper once to read offline. The tablet uses the saved web snapshot, offline interactive archive, or original PDF alongside translations prepared on Windows. Open the interactive article on Windows first to populate its resource cache. Missing online data and translations remain unavailable offline. Re-download a paper after preparing new translations.

Progress is shared in both directions. Concurrent edits prompt a choice between the two positions. Highlights and anchored notes synchronize with the Windows companion. Chat history stays on the tablet. Press and hold text to open the selection toolbar. Choose the marker or underline, then a color to save. You can also annotate, record a question, copy, look up a saved passage, or ask AI about the selection. Tap **侧栏** for questions and annotations. Open an annotation to jump back, or choose **删除** to remove it. The question panel moves beside or below the page according to available width, keeps the draft when switching tabs, and keeps the composer above the keyboard. Use the header to change reading language, use the table of contents, change reading appearance and synchronize. The original PDF has its own zoom controls.

For questions, install Termux and its codex package, sign in on the tablet, set `allow-external-apps = true` in the Termux properties and grant EasyRead its Termux run-command permission. The app sends the question and excerpt via standard input and displays the returned answer. See the [Termux reference](https://github.com/termux/termux-app/wiki/RUN_COMMAND-Intent).

Version 0.1.1 was tested on a Redmi Pad Pro running Android 16 and HyperOS 3. The test covered a real Codex reply inside the reader, a long-press highlight, a form PDF, an archived interactive chart, and reading progress shared with Windows. See the [Chinese setup guide](../平板使用指南.md) and [device test results](redmi-tablet-check.md).


## Tablet 0.2.0

Use the layout switch to move between the cached interactive article and the same reflow renderer used by EasyRead for Windows. PDF papers open as reflowed text. Select PDF to compare with the original pages side by side in a wide landscape window, or toggle between views in portrait. Page following can be disabled and the PDF has its own zoom and form controls. The search button finds both languages. Use the return arrow after a jump. Reading appearance includes text size, font, measure, spacing, bilingual order and night mode. Narrow windows group tools in the overflow menu.

Edit, recolor, filter or undo annotations in the sidebar. Offline edits are queued per note and survive article updates. Concurrent edits to the same note require a choice during manual synchronization. The Windows share list includes a revision for each paper. Open Downloads to check immediately or retry a failed update. The library checks once daily while connected.
