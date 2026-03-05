import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Table } from "lucide-react";
import { usePatientMetrics } from "@/hooks/useDatabase";

export default function KPIReports() {
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { metrics, loading: metricsLoading } = usePatientMetrics();

  useEffect(() => {
    const fetch = async () => {
      const { data } = await (supabase.from("kpi_reports") as any).select("*").order("report_date", { ascending: false }).limit(30);
      setReports(data || []);
      setLoading(false);
    };
    fetch();
  }, []);

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">KPI Reports</h1>
        <p className="page-description">Daily aggregated KPIs (auto-generated)</p>
      </div>

      <div className="kpi-card">
        <h3 className="text-sm font-medium text-muted-foreground mb-3">Patient Treatment Metrics (30d)</h3>
        {metricsLoading ? (
          <div className="flex justify-center py-6"><span className="animate-spin w-6 h-6 border-2 border-primary/30 border-t-primary rounded-full"/></div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
            {metrics && metrics.length > 0 ? metrics.map((m: any) => (
              <div key={m.ward_id} className="p-3 bg-muted/30 rounded-lg">
                <div className="text-sm font-medium">{m.ward_name}</div>
                <div className="text-xl font-bold mt-2">{m.current_inpatients}</div>
                <div className="text-xs text-muted-foreground mt-1">Inpatients</div>
                <div className="mt-2 text-sm">Admissions (30d): <strong>{m.admissions}</strong></div>
                <div className="text-sm">Discharges (30d): <strong>{m.discharges}</strong></div>
                <div className="text-sm">Avg LOS (days): <strong>{m.avg_los_days ? Number(m.avg_los_days).toFixed(1) : 'N/A'}</strong></div>
              </div>
            )) : (
              <div className="col-span-3 text-sm text-muted-foreground">No ward metrics available</div>
            )}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-12"><span className="animate-spin w-6 h-6 border-2 border-primary/30 border-t-primary rounded-full"/></div>
        ) : reports.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">No KPI reports generated yet</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-3 px-4">Date</th>
                  <th className="text-left py-3 px-4">Avg Response (ms)</th>
                  <th className="text-left py-3 px-4">Readmission Rate</th>
                  <th className="text-left py-3 px-4">Avg Length of Stay (days)</th>
                </tr>
              </thead>
              <tbody>
                {reports.map(r => (
                  <tr key={r.id} className="border-b border-border/50 hover:bg-muted/50 transition">
                    <td className="py-3 px-4">{new Date(r.report_date).toLocaleDateString()}</td>
                    <td className="py-3 px-4">{r.avg_response_ms ? Number(r.avg_response_ms).toFixed(0) : 'N/A'}</td>
                    <td className="py-3 px-4">{r.readmission_rate !== null ? (Number(r.readmission_rate) * 100).toFixed(1) + '%' : 'N/A'}</td>
                    <td className="py-3 px-4">{r.avg_length_of_stay ? Number(r.avg_length_of_stay).toFixed(1) : 'N/A'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
