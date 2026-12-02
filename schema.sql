begin;

CREATE TABLE IF NOT EXISTS products (
 id bigint PRIMARY KEY, barcode TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
 size TEXT NOT NULL, color TEXT NOT NULL, price bigint NOT NULL CHECK(price >= 0),
 stock bigint NOT NULL CHECK(stock >= 0)
);
CREATE TABLE IF NOT EXISTS variant_options (
 kind TEXT NOT NULL CHECK(kind IN ('size', 'color')),
 value TEXT NOT NULL, normalized TEXT NOT NULL,
 PRIMARY KEY(kind, normalized)
);
CREATE TABLE IF NOT EXISTS sales (
 id bigint PRIMARY KEY, token TEXT UNIQUE NOT NULL, created timestamptz NOT NULL,
 total bigint NOT NULL, discount bigint NOT NULL, paid bigint NOT NULL,
 method TEXT NOT NULL, original bigint REFERENCES sales(id), card_amount bigint
);
CREATE TABLE IF NOT EXISTS lines (
 sale bigint NOT NULL REFERENCES sales(id), product bigint NOT NULL REFERENCES products(id),
 name TEXT NOT NULL, size TEXT NOT NULL, color TEXT NOT NULL, qty bigint NOT NULL, price bigint NOT NULL, line_total bigint NOT NULL,
 PRIMARY KEY(sale, product)
);
create table if not exists register_state (key text primary key, value jsonb not null);
create index if not exists sales_created_idx on sales(created);
create index if not exists sales_original_idx on sales(original);

alter table public.products enable row level security;
revoke all on public.products from anon,authenticated;
alter table public.variant_options enable row level security;
revoke all on public.variant_options from anon,authenticated;
alter table public.sales enable row level security;
revoke all on public.sales from anon,authenticated;
alter table public.lines enable row level security;
revoke all on public.lines from anon,authenticated;
alter table public.register_state enable row level security;
revoke all on public.register_state from anon,authenticated;
commit;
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
