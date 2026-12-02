BEGIN;
ALTER TABLE public.grn_items ADD COLUMN IF NOT EXISTS selling_price bigint CHECK(selling_price>0);
COMMIT;
