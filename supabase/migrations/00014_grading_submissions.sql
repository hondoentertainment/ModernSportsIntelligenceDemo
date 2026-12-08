-- Grading submissions for the on-device book.
-- FILE ONLY. Do not apply this migration from an engineering PR.
-- The demo stores rows in user_data under msi_grading_submissions_v1__<user id>.
-- Cert values here are the number printed on the slab, not a credential.

CREATE TABLE IF NOT EXISTS grading_submissions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  card_id TEXT,
  player TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  company TEXT NOT NULL CHECK (company IN ('PSA', 'BGS', 'SGC', 'CGC')),
  service_level TEXT NOT NULL CHECK (service_level IN ('economy', 'regular', 'express')),
  declared_value NUMERIC NOT NULL CHECK (declared_value >= 0),
  fees_usd NUMERIC NOT NULL CHECK (fees_usd >= 0),
  expected_days INTEGER NOT NULL CHECK (expected_days > 0),
  submitted_on DATE NOT NULL,
  expected_return_on DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_transit', 'at_grader', 'returned')),
  returned_grade TEXT,
  cert_number TEXT,
  returned_on DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grading_submissions_user ON grading_submissions(user_id);

ALTER TABLE grading_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS grading_submissions_select ON grading_submissions;
CREATE POLICY grading_submissions_select
  ON grading_submissions FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS grading_submissions_insert ON grading_submissions;
CREATE POLICY grading_submissions_insert
  ON grading_submissions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS grading_submissions_update ON grading_submissions;
CREATE POLICY grading_submissions_update
  ON grading_submissions FOR UPDATE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS grading_submissions_delete ON grading_submissions;
CREATE POLICY grading_submissions_delete
  ON grading_submissions FOR DELETE
  USING (auth.uid() = user_id);
