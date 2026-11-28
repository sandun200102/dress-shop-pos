# V4 development update
1. Back up Supabase and the desktop userData directory (including offline.sqlite). Sync all pending bills first. Stop registers during migration.
2. Existing database: run upgrade-v4.sql once in Supabase SQL Editor. New database: schema.sql, business.sql, then upgrade-v4.sql. Do not reset existing tables.
3. Deploy the complete new source to Render (backend and web frontend changed). Do not mix old and new builds: GRN supplier selection and category validation now require the updated UI.
4. On Windows, extract the new source to a separate folder. npm install, npm run desktop, then npm run desktop:win. Existing appId and database location are unchanged. Never delete offline.sqlite. If installer creation fails, npm run build then npx electron-builder --win --x64 --dir.
5. Use a test database before live billing. Test admin and staff permissions, category/supplier archive, GRN filters, profit with discounts and returns, bad-item restoration, voiding, stock and sync.

## Scope and limitations
- Finance: Income/Expense reports are cash movement reports, not an accrual P&L. Supplier gross profit uses latest GRN unit cost and supplier at checkout; it is an estimate, not actual batch/FIFO attribution. Old and manual lines without cost remain unknown. Offline upload uses most recent GRN by recorded sale day; same-day changes can affect attribution. No reliable net operating profit calculation yet.
- Supplier and category deletion archives records; historical transactions stay intact. Admin only for management. GRN filtering is by supplier ID.
- Returns already restock sellable items automatically. Return history and label preview added. Damaged stock can be removed via Bad Items and restored once by admin; no direct return-linked damage workflow yet.
- Bills: admin password plus reason required to void an original sale with no linked returns; stock restored in same transaction. Archived bills view only. No direct bill editing (use void and reissue). Linked returns/exchanges cannot be voided.
- New management modules require online access; offline checkout remains unchanged. Existing two-way sync retained; business reports may need manual navigation/date refresh. Keyboard preferences are per browser/device.
- Eight existing regression tests passed. Server JS and JSX parse checks passed. No live PostgreSQL migration, Windows EXE build, full browser test or printer verification performed.
