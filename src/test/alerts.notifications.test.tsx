import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AlertsNotifications from '@/pages/AlertsNotifications';
import * as supabaseClient from '@/integrations/supabase/client';
import { AuthContext } from '@/contexts/AuthContext';

// mock hooks to return controllable data
vi.mock('@/hooks/useDatabase', () => ({
  useAlerts: () => ({ alerts: [], refetch: vi.fn() }),
  usePatients: () => ({ patients: [{ id: 'p1', full_name: 'Alice' }], refetch: vi.fn() }),
  useWards: () => ({ wards: [] }),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn(() => ({ insert: vi.fn(), update: vi.fn(), select: vi.fn().mockResolvedValue({ data: [] }) })),
  },
}));

describe('AlertsNotifications interactions', () => {
  const supabase = (supabaseClient as any).supabase;
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('raises emergency alert when form submitted', async () => {
    render(
      <AuthContext.Provider value={{ user: { role: 'nurse' } } as any}>
        <AlertsNotifications />
      </AuthContext.Provider>
    );

    // select patient and fill ward
    const patientSelect = await screen.findByRole('combobox', { name: /select patient/i });
    fireEvent.change(patientSelect, { target: { value: 'p1' } });
    const wardInput = screen.getByPlaceholderText(/ward name/i);
    fireEvent.change(wardInput, { target: { value: 'ICU' } });
    const button = screen.getByText(/Raise Emergency/i);
    fireEvent.click(button);

    expect(supabase.from).toHaveBeenCalledWith('alerts');
    const insertMock = supabase.from().insert;
    expect(insertMock).toHaveBeenCalled();
    const callArg = insertMock.mock.calls[0][0][0];
    expect(callArg.patient_id).toBe('p1');
    expect(callArg.ward_name).toBe('ICU');
    expect(callArg.alert_type).toBe('critical');
    expect(callArg.status).toBe('pending');
  });

  it('marks alert as arrived when nurse clicks button', async () => {
    // override useAlerts to return a pending alert
    (require('@/hooks/useDatabase').useAlerts as any) = () => ({ alerts: [{ id: 'a1', alert_type: 'critical', acknowledged: false, patient_id: 'p1', ward_name: 'ICU', alert_time: new Date().toISOString(), status: 'pending' }], refetch: vi.fn() });
    render(
      <AuthContext.Provider value={{ user: { role: 'nurse' } } as any}>
        <AlertsNotifications />
      </AuthContext.Provider>
    );

    const markBtn = await screen.findByText(/Mark Arrived/i);
    fireEvent.click(markBtn);

    expect(supabase.from).toHaveBeenCalledWith('alerts');
    const updateMock = supabase.from().update;
    expect(updateMock).toHaveBeenCalled();
    const updateArg = updateMock.mock.calls[0][0];
    expect(updateArg).toHaveProperty('nurse_arrival_time');
  });
});
