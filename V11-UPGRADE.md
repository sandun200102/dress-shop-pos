# HRM and payroll upgrade

Back up the Supabase database. On an existing V10 installation, run `upgrade-v11.sql` and then `upgrade-v12.sql` in Supabase SQL Editor before deploying the updated server and web build. For a fresh database, apply `schema.sql`, `business.sql`, `upgrade-v4.sql`, `upgrade-v5.sql`, `upgrade-v8.sql`, `upgrade-v11.sql`, then `upgrade-v12.sql` in order. Build the Windows client from the same source after deploying the server.

Create job roles and assign staff accounts in Super Admin. Link accounts to employee profiles in HRM, where bank details are optional. Job roles describe staff assignments. POS feature access is managed using each account’s permissions.

Daily payroll is daily rate × days present. Monthly payroll uses the full configured monthly rate. Both add overtime at the hourly rate and deduct advances recorded in the payroll month. The staff dashboard shows a current estimate. Unpaid salary reports use the employee’s current rates. Generate a fresh report if inputs change before payment. Mark a salary paid after the month’s attendance and advances are complete. Paid months are locked. Advances and the remaining salary payment post to Finance separately on their payment dates. When advances exceed current earnings, the estimate shows the shortfall and payroll generation waits until earnings cover those advances.

For an installation already on V11, run only `upgrade-v12.sql`. Super Admin employee deletion archives the employee profile and releases its POS username link while preserving payroll, attendance, advances, and Finance history. Archived profiles remain available in HRM through Show archived employees.
