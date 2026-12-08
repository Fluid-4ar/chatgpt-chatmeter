# Chat Meter 1.4.0

Chat Meter counts text tokens for the active branch of a ChatGPT conversation.

## Install or update

1. For a new installation, extract the ZIP into a folder. To update, overwrite the files **in the existing extension folder**, then reload the existing entry. Chrome gives an unpacked extension a different ID when it is loaded from another directory.
2. Open `chrome://extensions/` and turn on developer mode.
3. Select **Load unpacked** and choose the folder containing `manifest.json`. If Chat Meter is already loaded from that folder, click **Reload** on its card.
4. Refresh ChatGPT. The page button defaults to the bottom right. The toolbar icon also opens the panel.

## Alerts and calibration

The dial shows progress toward a personal alert line in text tokens. Its major ticks are 10 percentage points apart. The small page button shows the same progress with a needle. Chat and Work have separate alert lines and samples. Chat Meter selects **Chat** or **Work** using the conversation's history and composer indicators. It uses Chat when no marker is available. Use the **Chat / Work** switch to correct the mode. Chat Meter remembers your choice for that conversation.

Each profile starts with a 100,000-token reference. The three default alerts fire at 80%, 90%, and 100% of that line. Open **Settings** to view the exact token counts, change the line, or adjust the first two alerts. Enable desktop notifications through the toolbar popup.

To calibrate, open a chat that reached ChatGPT's conversation length limit, verify its history, and select **Add sample**. Updating a sample from the same chat replaces its prior count. Chat Meter retains up to 40 samples per profile. The sample range appears in **Settings**.

| Sample count | Alert line | Display |
| --- | --- | --- |
| 1–4 | Median | Provisional |
| 5 or more | 25th percentile | Middle 50% of samples, from P25 through P75 |

The range describes sampled chats, and the alert line uses its lower edge for earlier notice. Use samples with similar amounts of visible text, attachments, and tool activity. Text-only counts exclude image and file contents, tool results, and hidden messages. Actual stopping points can vary, and ChatGPT's true remaining allowance is unavailable.

## Keep or move saved settings

Calibration samples in v1.2 had no Chat or Work label. They are kept as unassigned samples, outside both profiles. Open the original chat, select its profile, then select **Add sample → Assign prior sample** to reuse its saved count.

To move settings to a new directory, open **Settings → Settings backup** in the installation that has your settings. Select **Export settings**, then use **Restore settings** in the other installation. Importing merges calibration samples with existing ones. Settings backups do not contain message text or scanned history counts.

If an update shows default settings, check for a second Chat Meter entry in `chrome://extensions/`. Use the directory of the original entry to keep its settings and saved history counts. Removing an extension clears its local data.

## History and privacy

**Scan** loads older turns and restores your position. Press Esc or **Stop** to cancel. **Import** accepts `conversations.json` and numbered files from a [ChatGPT data export](https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data). The status next to **History** opens the message and token breakdown.

Verified history stays available while you continue the same chat. New turns are added when they match the end of that branch or a new prompt sent from the composer. While a turn is loading, the panel can show the last verified count. A different branch or incomplete history can require another scan.

Chat Meter uses `o200k_base` for user and assistant text. Counts based on rendered text can vary with formatting. With **Remember counts** enabled, the extension keeps hashed message IDs and counts on this device, along with settings and calibration samples. Turning it off clears cached counts. Chat text remains local and is never stored by the extension. In incognito or recognized temporary chats the extension skips saving counts.

The round dial takes its shape from Subaru's [BRZ digital instrument cluster](https://www.subaru.com/vehicles/brz/gallery.html).

Developer checks are in `tests/README.md`.
