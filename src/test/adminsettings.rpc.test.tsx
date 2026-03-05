import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AdminSettings from '@/pages/AdminSettings';
import * as supabaseClient from '@/integrations/supabase/client';
import { AuthContext } from '@/contexts/AuthContext';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(() => ({ select: vi.fn().mockResolvedValue({ data: [] }) })), } }));

describe('AdminSettings RPC buttons', () => {
  beforeEach(() => {
    (supabaseClient as any).supabase.rpc.mockReset();
  });

  it('calls refresh_kpi_reports when Run KPI Refresh clicked', async () => {
    (supabaseClient as any).supabase.rpc.mockResolvedValue({ error: null });

    render(
      <AuthContext.Provider value={{ user: { role: 'admin' } } as any}>
        <AdminSettings />
      </AuthContext.Provider>
    );

    const button = await screen.findByText(/Run KPI Refresh/i);
    fireEvent.click(button);

    expect((supabaseClient as any).supabase.rpc).toHaveBeenCalledWith('refresh_kpi_reports');
  });
});
