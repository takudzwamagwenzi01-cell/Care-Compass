-- Ensure pgcrypto is available for gen_random_uuid()
-- Run this migration before others that use gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- No transaction wrapper: extension creation is safe and idempotent
