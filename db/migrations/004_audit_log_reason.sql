-- audit_log.reason
--
-- server/lib/auth.js audit() has always written a `reason` column (used when
-- a published result is reopened or returned, so the correction carries its
-- justification). The original schema did not define it, so every audit
-- insert failed with "column reason does not exist" and was swallowed by the
-- .catch() — meaning nothing has actually been audited so far. Add it.
ALTER TABLE app.audit_log ADD COLUMN IF NOT EXISTS reason TEXT;
