# V9 – Return panel close and receipt entry

Based on V8. No additional database migration is required if V8 is already installed.

- Original receipt number uses a text field with numeric input mode, digits-only input, and positive safe-integer validation. Type, paste, use the popup keypad, or press Enter to open.
- Close in the return panel cancels the unsaved checkout, clears return quantities, item choices, exchange cart and payment details, and returns focus to receipt entry. Confirmation is required if quantities or replacement items are selected. Saved receipts are unaffected.
- Opening a different receipt prompts before discarding an existing checkout. Closing/opening is blocked while scans are pending.

Deploy updated source to Render for web. For Windows, extract V9, configure the existing cloud URL, run `npm install` then `npm run desktop`. Rebuild with `npm run desktop:win` or `npm run build` followed by `npx electron-builder --win --x64 --dir`. Open the new executable, not an older shortcut. Back up and sync pending offline sales first.

Tests: 8 existing offline/sync tests and 9 existing mock return tests passed. JSX transpilation checks passed. Actual browser input, close interaction, full Vite build, live database and Windows runtime were not tested here.
