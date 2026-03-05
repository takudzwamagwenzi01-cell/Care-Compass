import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react-hooks';
import * as db from '@/integrations/supabase/client';
import { usePatientMetrics } from '@/hooks/useDatabase';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: vi.fn(),
    channel: () => ({ on: () => ({ subscribe: () => {} }), subscribe: () => {}, remove: () => {} }),
    removeChannel: () => {}
  }
}));

describe('usePatientMetrics', () => {
  beforeEach(() => {
    (db as any).supabase.rpc.mockReset();
  });

  it('fetches metrics on mount', async () => {
    (db as any).supabase.rpc.mockResolvedValue({ data: [{ ward_id: '1', ward_name: 'A', current_inpatients: 5, admissions: 10, discharges: 8, avg_los_days: 3.2 }], error: null });

    const { result, waitForNextUpdate } = renderHook(() => usePatientMetrics());
    await waitForNextUpdate();

    expect((db as any).supabase.rpc).toHaveBeenCalledWith('get_patient_treatment_metrics', {});
    expect(result.current.metrics.length).toBe(1);
    expect(result.current.loading).toBe(false);
  });
});
