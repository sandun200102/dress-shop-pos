BEGIN;
CREATE TABLE IF NOT EXISTS public.receipt_print_jobs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 receipt bigint NOT NULL REFERENCES public.sales(id),
 payload text NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','claimed','sent','failed')),
 created timestamptz NOT NULL DEFAULT now(),
 claimed_at timestamptz,
 finished timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS receipt_print_active ON public.receipt_print_jobs(receipt) WHERE status IN ('queued','claimed');
ALTER TABLE public.receipt_print_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.receipt_print_jobs FROM anon,authenticated;
COMMIT;
