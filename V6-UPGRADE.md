# V6 UI update

Based on V5. No new database migration. Existing V4 and V5 migrations are required.

- Finance: six large summary cards, shared daily / last 7 days / month-to-date / all-time / custom range. Today's cards remain independent. Totals are cash movements; profit means known FIFO gross profit, excluding unknown costs. Existing provisional operating result remains in Profit. Refreshes every 15 seconds and after desktop sync. Offline data can be cached or unavailable.
- Sticky colored top bar, horizontal responsive inventory and shop settings forms, existing thermal logo in header and sidebar. Existing logo is monochrome, not original color.
- Deploy updated source to GitHub/Render (registerInfo now returns receiptLogo). Rebuild desktop from this folder: npm install; npm run desktop. For packaging: npm run desktop:win. Do not delete local SQLite or pending sales.
- Back up and sync first. Existing offline tests passed (8/8); JSX syntax and changed server files checked. Full build, live PostgreSQL, responsive browser and Windows printer/installer not tested here. V5 accounting and offline limitations remain.
