# Dress Shop POS — Supabase web edition

The browser UI and Node/Express API run as one web service. Supabase PostgreSQL stores stock, sales, receipt branding and staff accounts. The existing username/permission system runs on the server with password hashes stored in PostgreSQL. Use one long-running Node instance for this release. An app restart signs users out. This edition requires a connection to the web application and database.

## Set up Supabase

1. Create a dedicated Supabase project.
2. Open **SQL Editor** and run the contents of `schema.sql`.
3. Open **Connect** and copy the PostgreSQL **Session pooler** connection string. Insert the database password, URL-encoding it if it contains special characters. Use the database URL on the server only. The API keys are not needed.
4. For local testing, copy `.env.example` to `.env` and fill in `DATABASE_URL`, `POS_ADMIN_USERNAME` and `POS_ADMIN_PASSWORD`. The first launch creates the account if one does not already exist. The password must have at least 10 characters. Once created, the two bootstrap variables can be removed.

## Run locally

Use Node.js 24:

```bat
npm ci
npm run build
npm start
```

Open `http://localhost:8787`. Sign in using the initial Super Admin credentials or the existing migrated account.

## Publish over HTTPS

Deploy this folder to a Node Web Service (for example Render). Use `npm ci && npm run build` as the build command and `npm start` as the start command. Set `DATABASE_URL`, `POS_ADMIN_USERNAME` and `POS_ADMIN_PASSWORD` in the host's private environment settings. Set `NODE_ENV=production` and `APP_ORIGIN` to the service's exact public HTTPS origin, without a path. The service uses the host's `PORT` if supplied. Open the HTTPS URL in Safari or Chrome on iPad. In Safari you can add it to the Home Screen.

## Bring over an existing Dress Shop POS

Before the first launch, stop the old POS and back up its local data folder. On the old or a trusted computer, configure the new project's database URL, then run this against the **empty** Supabase schema:

```bat
npm run import:sqlite -- "%APPDATA%\Dress Shop POS"
```

Use the actual folder containing `shop.sqlite`, optionally with `register-account.json` and `settings.json`. Depending on the original build it may be `%APPDATA%\dress-shop-pos`. The importer copies products, sales, line items, variant options, accounts, and shop/receipt logo settings in one transaction. It leaves the original files intact. For an import, start the new web service after the import completes.

## Checkout and 58 mm receipts

**Save & print** records the sale and opens the browser print dialog directly. **Print receipt** on the saved checkout bill does the same. Choose the printer's 58 mm roll format in the print dialog or driver. For a USB/Bluetooth printer installed on the Windows PC, open the same hosted app on that PC and use **Sales → Reprint**. The hosted service does not send raw commands to a local Windows printer and cannot make an unsupported printer appear on an iPad. Receipt logos are still set from **Super Admin → Receipt branding**.

Use the Supabase dashboard or a database dump for production backups. Desktop backup and restore controls are not used in this edition.

## Finance, HRM and goods received

Run `business.sql` in Supabase SQL Editor after `schema.sql`. If you already use the web POS, run only `business.sql` and redeploy. This adds tables alongside the existing data.

- **Finance** records additional income and expenses. Its date-filtered report combines manual entries with POS sales/refunds, paid salaries and supplier payments. Unpaid GRN balances appear in the GRN report. Avoid entering those automatic amounts again as manual entries.
- **HRM** manages employee profiles and monthly salary records with base salary, bonus, deduction and paid date. Create staff login accounts under **Super Admin** and enter the matching POS username on each employee profile. **Staff Dashboard** shows the signed-in employee's own details and salary history.
- **GRN** receives existing stock variants, records supplier references and unit costs, and increases stock on save. Choose **Cash**, **Credit**, or **Mixed (Cash + Credit)**. Mixed allows any partial cash amount. Open the GRN later to record supplier payments against the remaining balance or print the note.
- **Sales**, **Finance**, **Salary** and **GRN** reports can print in **58 mm**, **80 mm** or **A5**. Set paper size and preferred printer names under **Print Settings**. Choices are remembered per browser and shown on the print preview. Select the physical printer and confirm the paper size in the browser print dialog.
- Super Admin can grant staff **Finance**, **HRM** or **GRN** permissions under **Users & permissions**.

## Windows checkout direct printing

1. In Windows, set your receipt printer as the default and set its paper size to the roll used at checkout (for example 58 mm). Turn off Windows automatic default-printer management if it keeps changing the printer.
2. Start the POS server as usual. For a hosted app add `POS_KIOSK_URL=https://your-pos.example.com` in the cashier PC's local `.env` beside the launcher. For a local POS, the launcher uses localhost and the configured port.
3. Double-click `Open-POS-Direct-Print.cmd` or run `npm run print:kiosk` on the Windows cashier PC. Sign in to the dedicated POS Chrome window. On a fresh profile Chrome uses its default print destination; confirm with one test receipt. Use this launcher each time to keep kiosk printing enabled.
4. Choose the matching paper in **Print Settings → Checkout bill**, and click **Save & print**. Chrome's kiosk mode submits the print job without a confirmation click. The saved preferred printer name is a reminder; printer routing comes from the cashier PC's print destination. Printing other pages from this dedicated window also uses Chrome kiosk printing. For reports that need manual printer selection, use the regular browser window.

The launcher works with Windows Chrome. iPad printing still uses the normal print dialog. Printer spool and paper output should be confirmed on the actual cashier PC.

## iPad direct printing through Windows Print Bridge

The iPad browser queues receipts. A Windows PC connected to a 58 mm or 80 mm ESC/POS printer sends them to its Windows printer queue. This supports one receipt printer per POS deployment. The Windows PC and bridge process must stay online. The bridge does not print to a printer paired only to the iPad.

1. Run `print-bridge.sql` in Supabase SQL Editor. For a new setup, run it after `schema.sql`.
2. Generate a random secret on a trusted computer: `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Set `POS_PRINT_BRIDGE_KEY` to that value in the server environment and restart or redeploy.
3. On the Windows PC, ensure the printer queue prints successfully. In the project folder on that PC, configure its local `.env` with the same `POS_PRINT_BRIDGE_KEY`, the exact Windows queue name in `POS_PRINT_BRIDGE_PRINTER`, and the hosted HTTPS POS URL in `POS_PRINT_BRIDGE_URL`. When the server runs on the same PC, you can use `http://localhost:8787`. A separate Windows worker only needs these three values.
4. On Windows run `npm run print:bridge` and leave the terminal open. On the iPad, open the POS and go to **Print Settings → Checkout bill**, select 58 mm or 80 mm, and enable **Use Windows Print Bridge for automatic receipt printing**.
5. **Save & print** from iPad now queues the receipt without opening a browser print dialog. Check the worker terminal and the Windows queue if it doesn't appear. A job is not automatically resent if delivery is uncertain, to avoid printing a duplicate. **Print receipt** on the last saved Checkout bill queues a reprint. Disable the setting to return to browser printing.

Keep the bridge key private. The browser never receives the key. Use HTTPS for a hosted worker connection. ESC/POS text is rendered using basic ASCII; the receipt logo uses raster graphics where supported by the printer.

For a Bluetooth POS-5805 that already prints from **POS-PrinterV1.0** on iPad, choose **Print Settings → Checkout bill → Checkout print method → POS-PrinterV1.0 — receipt image**. Save and print opens a 384-pixel PNG. Touch and hold the preview to save it to Photos, then use **Print Image** in the printer app and select the photo. This workflow uses the printer app and does not require a Windows PC to relay the print job.
