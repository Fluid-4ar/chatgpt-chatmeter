# Checks

Run these from the extension directory.

- `node --test tests/core.test.cjs` with Node 20+ checks counting, branch identity, pagination, cache compatibility, calibration, profile isolation, settings migration, and append behavior.
- `python tests/compare_tiktoken.py` compares 2,064 deterministic cases with tiktoken. Install Python tiktoken 0.14.0 for the comparison.
- `python tests/ui_integration.py` uses Python Playwright with a Chromium headless shell. Set `CHROME_BIN` if using a separate Chrome Headless Shell binary. It checks the packaged UI and scripts with simulated ChatGPT conversations and extension APIs. Set `METER_SHOTS` to save local fixture screenshots.
- `python tests/build_bridge.py` rebuilds the self-contained observer after changes to the history parser or its wrapper.

The browser fixtures cover a user sending another message after a full scan, including a virtualized timeline that temporarily drops the verified history from the DOM. The fixtures also cover the native history badge shape, unassigned sample migration, backup and restore, and the unframed percentage label. They do not connect to a signed-in account.
