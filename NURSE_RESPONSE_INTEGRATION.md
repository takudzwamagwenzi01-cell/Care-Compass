# Nurse Response Integration Guide

## Overview
The Nurse Response system is now fully integrated. When a nurse signs in and clicks "Responded" on an active emergency, the system automatically:

1. **Records the response** (time, categorization as fast/slow)
2. **Stores metrics** (response time in minutes, response category)
3. **Updates Code Blue Management** dashboard with real-time metrics

## Component Architecture

### 1. AlertsNotifications Page
**Location:** `src/pages/AlertsNotifications.tsx`
- Creates alerts with:
  - `alert_type`: critical/warning/info
  - `patient_id`: Links alert to specific patient
  - `ward_name`: Ward where alert originated
  - `alert_time`: When alert was triggered

### 2. NurseDashboard Page (Nurse Only)
**Location:** `src/pages/NurseDashboard.tsx`
- Displays active critical alerts awaiting nurse response
- **Responded Button** logs:
  - `acknowledged`: true
  - `acknowledged_by`: User ID (for audit trail)
  - `nurse_arrival_time`: When nurse responded
  - `response_time_minutes`: Calculated time from alert to response
  - `response_category`: "fast" (<3 min) or "slow" (≥3 min)
  - `status`: "resolved"
- Toast notification shows: `"Response recorded: X minutes (Fast/Slow)"`

### 3. Code Blue Management Page
**Location:** `src/pages/CodeBlueManagement.tsx`
- **Aggregates data** from both:
  - Code Blue events table
  - Alerts table (critical alerts with responses)

- **Displays KPI Cards:**
  1. **Avg Response** = Sum of all response times / Total emergencies
  2. **Fastest** = Minimum response time
  3. **Slowest** = Maximum response time
  4. **Fast (<3 min)** = Count + percentage of responses < 3 minutes
  5. **Slow (≥3 min)** = Count + percentage of responses ≥ 3 minutes

- **Ward-Level Analytics:**
  - Bar chart showing average response time by ward
  - Combines responses from both code blue events and alerts
  - Shows response count per ward

- **Emergency Timeline:**
  - Chronological list of all emergencies (events + critical alerts)
  - Shows response status: "Pending", "X min (Fast)", or "X min (Slow)"
  - Color coded: Green for fast, yellow for slow, red for pending

## Database Migration

**Status:** ⏳ PENDING - Must be applied to Supabase

**Migration File:** `supabase/migrations/20260302123456_add_alert_fields_if_missing.sql`

### How to Apply:

1. Go to [Supabase Dashboard](https://app.supabase.com/project/gugqbdfmaogfjfjvzuel/sql/new)
2. Copy the SQL below:

```sql
ALTER TABLE public.alerts
  ADD COLUMN IF NOT EXISTS patient_id UUID,
  ADD COLUMN IF NOT EXISTS ward_name TEXT,
  ADD COLUMN IF NOT EXISTS alert_time TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS nurse_arrival_time TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS response_time_minutes NUMERIC,
  ADD COLUMN IF NOT EXISTS response_category TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';

-- Add foreign key for patient_id if not already present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'alerts_patient_id_fkey'
  ) THEN
    ALTER TABLE public.alerts
      ADD CONSTRAINT alerts_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.patients(id);
  END IF;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END;
$$;

-- Add a status check constraint if missing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'alerts_status_check'
  ) THEN
    ALTER TABLE public.alerts
      ADD CONSTRAINT alerts_status_check CHECK (status IN ('pending','resolved'));
  END IF;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END;
$$;
```

3. Click **Run** (or press `Ctrl+Enter`)
4. Confirm execution

### What Gets Added to `alerts` Table:
- `patient_id` - UUID foreign key to patients table
- `ward_name` - Text field for ward location
- `alert_time` - Timestamp when alert was triggered
- `nurse_arrival_time` - Timestamp when nurse responded
- `response_time_minutes` - Numeric duration
- `response_category` - Text field: "fast" or "slow"
- `status` - Current state: "pending" or "resolved"

## Workflow: Creating an Alert → Nurse Response → Metrics

### Step 1: Create Alert
1. Any user goes to **Alerts & Notifications** page
2. Selects Patient and Ward from dropdowns
3. Selects alert type (Critical/Warning/Info)
4. Clicks **"Create Alert"**
5. Alert stored with `patient_id`, `ward_name`, `alert_time`

### Step 2: Nurse Responds
1. Nurse logs in
2. Navigates to **Active Emergencies** (NurseDashboard)
3. Sees list of unacknowledged critical alerts
4. Clicks **"Responded"** button
5. System records:
   - Response time calculated automatically
   - Categorized as Fast or Slow
   - Toast shows: "Response recorded: 2 minutes (Fast)"

### Step 3: Metrics Updated
1. Code Blue Management page auto-refreshes
2. Shows updated KPIs:
   - Average Response Time = Sum of all response times / Total emergencies
   - Fast Response Count increases
   - Ward averages recalculate

## Current State (Before Migration Applied)

The system will gracefully degrade:
- ✅ Nurses can still click "Responded"
- ✅ Response time calculated and shown in toast
- ✅ Alert marked as acknowledged
- ❌ Response metrics not persisted (requires migration)
- ❌ Code Blue Management won't show response details

**Error Toast:** "⚠️ Apply database migration to persist response metrics"

## After Migration Applied

- ✅ All response data persists
- ✅ Code Blue Management shows complete metrics
- ✅ Ward-level analytics populate
- ✅ Timeline shows response categorization
- ✅ Audit trail complete

## Testing Checklist

After applying migration:

- [ ] Create an alert as any user
- [ ] Sign in as nurse
- [ ] See alert in "Active Emergencies"
- [ ] Click "Responded" within 3 minutes
- [ ] See "Fast" confirmation toast
- [ ] Go to Code Blue Management
- [ ] Verify KPI cards updated
- [ ] Check ward appears in chart
- [ ] Verify response shows as "X min (Fast)" in timeline
- [ ] Create another alert and respond after 3+ minutes
- [ ] Verify it shows as "Slow"
- [ ] Check "Fast" and "Slow" counts updated

## File Changes Summary

| File | Change |
|------|--------|
| `src/pages/NurseDashboard.tsx` | Added full response tracking with try/fallback |
| `src/pages/AlertsNotifications.tsx` | Added patient_id, ward_name, alert_time to insert |
| `src/pages/CodeBlueManagement.tsx` | Already configured to read alerts with response data |
| `supabase/migrations/...` | New migration file with all required columns |

## Quick Links

- 📊 [Code Blue Management](http://localhost:5173/code-blue-management)
- 🏥 [Nurse Dashboard](http://localhost:5173/nurse-dashboard) (nurses only)
- 🔔 [Alerts & Notifications](http://localhost:5173/alerts)
- 📱 [Supabase Dashboard](https://app.supabase.com/project/gugqbdfmaogfjfjvzuel/sql/new)

---

**Status:** Ready for production once migration is applied to Supabase
