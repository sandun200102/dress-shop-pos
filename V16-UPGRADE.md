# V16 — Standard browser printing
- Web: Print receipt opens the normal browser print dialog and prints the same HTML preview. No Print Bridge, WebUSB, Web Serial or additional service.
- Desktop: existing RAW printing and printer selection remain unchanged.
- Web: select the actual printer in the dialog; set matching 58/80 mm paper, no margins, scale 100%, headers and footers off. Generic / Text Only cannot preserve graphical layout through standard browser printing; install a compatible graphics driver for formatted receipts.
- Stop any running V15 bridge and remove its startup shortcut if configured. No new database migration beyond V14.
- Deploy with npm install && npm run build, then npm start. Physical printing not verified.
