BEGIN;
SELECT pg_advisory_xact_lock(18912066);
CREATE TABLE IF NOT EXISTS return_dispositions (
 sale bigint NOT NULL, product bigint NOT NULL,
 status text NOT NULL CHECK(status IN ('stock','damaged','pending')),
 target bigint REFERENCES products(id), manual_batch bigint REFERENCES stock_batches(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(sale,product), FOREIGN KEY(sale,product) REFERENCES lines(sale,product)
);
ALTER TABLE return_dispositions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON return_dispositions FROM anon,authenticated;
COMMIT;
