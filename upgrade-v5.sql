BEGIN;
SELECT pg_advisory_xact_lock(18912066);
CREATE TABLE IF NOT EXISTS stock_batches(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,product bigint NOT NULL REFERENCES products(id),grn bigint REFERENCES grns(id),supplier_id bigint REFERENCES suppliers(id),unit_cost bigint CHECK(unit_cost>=0),remaining bigint NOT NULL CHECK(remaining>=0),received timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sale_batch_allocations(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,sale bigint NOT NULL,product bigint NOT NULL,batch bigint NOT NULL REFERENCES stock_batches(id),qty bigint NOT NULL CHECK(qty<>0),FOREIGN KEY(sale,product) REFERENCES lines(sale,product));
CREATE INDEX IF NOT EXISTS stock_batches_fifo ON stock_batches(product,received,id) WHERE remaining>0;
CREATE INDEX IF NOT EXISTS sale_batches_lookup ON sale_batch_allocations(sale,product);
-- Existing stock provenance cannot be reconstructed reliably. Never invent cost.
INSERT INTO stock_batches(product,remaining) SELECT p.id,p.stock FROM products p WHERE p.id>0 AND p.stock>0 AND NOT EXISTS(SELECT 1 FROM stock_batches b WHERE b.product=p.id);
CREATE OR REPLACE FUNCTION pos_take_fifo(p bigint,q bigint) RETURNS TABLE(batch bigint,qty bigint) LANGUAGE plpgsql AS $$
DECLARE r record; n bigint; left_qty bigint:=q;
BEGIN
 FOR r IN SELECT id,remaining FROM stock_batches WHERE product=p AND remaining>0 ORDER BY received,id FOR UPDATE LOOP
  EXIT WHEN left_qty=0;
  n:=LEAST(left_qty,r.remaining);
  UPDATE stock_batches SET remaining=remaining-n WHERE id=r.id;
  batch:=r.id;qty:=n;RETURN NEXT;
  left_qty:=left_qty-n;
 END LOOP;
 IF left_qty<>0 THEN RAISE EXCEPTION 'FIFO stock discrepancy for product %',p; END IF;
END $$;
-- Reconcile explicit inventory adjustments as unknown-cost additions or FIFO removals.
CREATE OR REPLACE FUNCTION pos_reconcile_stock(p bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE delta bigint;
BEGIN
 SELECT stock-COALESCE((SELECT SUM(remaining) FROM stock_batches WHERE product=p),0) INTO delta FROM products WHERE id=p;
 IF delta>0 THEN INSERT INTO stock_batches(product,remaining) VALUES(p,delta);
 ELSIF delta<0 THEN PERFORM pos_take_fifo(p,-delta); END IF;
END $$;
ALTER TABLE stock_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_batch_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stock_batches,sale_batch_allocations FROM anon,authenticated;
REVOKE ALL ON FUNCTION pos_take_fifo(bigint,bigint),pos_reconcile_stock(bigint) FROM PUBLIC,anon,authenticated;
CREATE TABLE IF NOT EXISTS bill_edits(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,sale bigint NOT NULL REFERENCES sales(id),edited_at timestamptz NOT NULL DEFAULT now(),actor text NOT NULL,reason text NOT NULL,before_data jsonb NOT NULL,after_data jsonb NOT NULL);
ALTER TABLE bill_edits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bill_edits FROM anon,authenticated;
COMMIT;
