# V19 - Web receipt printing through a local print bridge

For a Windows computer with a 58/80 mm ESC/POS printer (works with the Generic / Text Only driver, like the desktop app). No database change.

1. Deploy the web app: `npm install && npm run build`, then restart.
2. On the shop computer, install Node.js and put `print-bridge.cjs`, `windows-thermal.cjs` and `start-print-bridge.cmd` in one folder.
3. Double-click `start-print-bridge.cmd` and enter the POS web address once. Keep the window open.
4. In the web POS: Print Settings > Find bridge printers > Checkout bill > choose the printer and paper size. Allow local network access if the browser asks.
5. To start with Windows: press Win+R, enter `shell:startup`, and put a shortcut to `start-print-bridge.cmd` there.

To change the POS address, delete `print-bridge.config.json`. Choose "Browser print dialog (no bridge)" to return to normal browser printing.
The bridge listens on 127.0.0.1 only. The POS must be opened over HTTPS (or http://localhost). Phones and tablets cannot use it.
