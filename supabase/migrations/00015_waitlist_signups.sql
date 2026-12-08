-- Landing waitlist. FILE ONLY. Do not apply this migration from an engineering PR.
-- The server API inserts with the service role. This table does not send email.
-- anon and authenticated have no grants and no policies.

CREATE TABLE IF NOT EXISTS public.waitlist_signups (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'landing',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT waitlist_signups_email_check CHECK (
    char_length(email) BETWEEN 3 AND 254
    AND email = lower(email)
    AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  CONSTRAINT waitlist_signups_source_check CHECK (source = 'landing')
);

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_email_key
  ON public.waitlist_signups (email);

ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waitlist_signups FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.waitlist_signups FROM anon, authenticated;

COMMENT ON TABLE public.waitlist_signups IS
  'Demo waitlist addresses. No email is sent from this table.';
