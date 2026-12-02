begin;
CREATE TABLE IF NOT EXISTS checkout_price_changes (
 sale bigint NOT NULL, product bigint NOT NULL, created timestamptz NOT NULL,
 actor text NOT NULL, name text NOT NULL, size text NOT NULL, color text NOT NULL, barcode text NOT NULL,
 original_price bigint NOT NULL, checkout_price bigint NOT NULL, qty bigint NOT NULL,
 PRIMARY KEY(sale,product), CHECK(original_price >= 0 AND checkout_price >= 0 AND qty > 0)
);
ALTER TABLE checkout_price_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON checkout_price_changes FROM anon,authenticated;
commit;
