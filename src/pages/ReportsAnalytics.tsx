import { useWards, useCodeBlueEvents, useFeedback, usePatients, useNurses, useAlerts } from "@/hooks/useDatabase";
import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { Download } from "lucide-react";

const COLORS = ["hsl(213,56%,24%)", "hsl(174,62%,38%)", "hsl(38,92%,50%)", "hsl(152,60%,40%)", "hsl(205,80%,56%)"];

export default function ReportsAnalytics() {
  const { patients } = usePatients();
  const { nurses } = useNurses();
  const { events: codeBlueEvents } = useCodeBlueEvents();
  const { alerts } = useAlerts();
  const { feedback } = useFeedback();
  const { wards } = useWards();

  const wardMap = Object.fromEntries(wards.map((w) => [w.id, w.name]));

  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(() => {
    const raw = localStorage.getItem("reports_auto_refresh_enabled");
    return raw === null ? true : raw === "1" || raw === "true";
  });
  const [refreshInterval, setRefreshInterval] = useState<number>(() => {
    const v = Number(localStorage.getItem("reports_refresh_interval_seconds") || "30");
    return Number.isNaN(v) ? 30 : Math.max(5, Math.floor(v));
  });
  // dummy tick to force recompute if hooks aren't realtime
  const [, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!autoRefreshEnabled) return;
    const id = setInterval(() => {
      if (cancelled) return;
      setTick((t) => t + 1);
    }, Math.max(5, refreshInterval) * 1000);
    return () => { cancelled = true; clearInterval(id); };
  }, [autoRefreshEnabled, refreshInterval]);

  const wardPatientData = wards.map((w) => ({
    name: w.name,
    value: patients.filter((p) => p.ward_id === w.id && !p.discharge_date).length,
  }));

  // Combine responses from code blue events and critical alerts (if any)
  const criticalAlerts = alerts ? alerts.filter((a) => a.alert_type === "critical") : [];

  const allResponses = [
    ...codeBlueEvents.filter((e) => e.response_minutes).map((e) => ({ responseMinutes: e.response_minutes, wardId: e.ward_id })),
    ...(alerts || []).filter((a) => (a as any).response_time_minutes).map((a) => ({ responseMinutes: (a as any).response_time_minutes, wardId: (a as any).ward_name })),
  ];

  const totalEmergencies = codeBlueEvents.length + criticalAlerts.length;

  // Responses per ward (combine code blue events and alerts)
  const wardResponseData = wards.map((w) => ({
    name: w.name,
    responses: (codeBlueEvents.filter((e) => e.response_minutes && e.ward_id === w.id).length) + ((alerts || []).filter((a) => (a as any).response_time_minutes && (a as any).ward_name === w.name).length),
  }));

  return (
    <div>
      <div className="page-header flex items-center justify-between">
        <div>
          <h1 className="page-title">Reports & Analytics</h1>
          <p className="page-description">Decision-making insights and performance evaluation</p>
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={autoRefreshEnabled}
              onChange={(e) => {
                const v = e.target.checked;
                setAutoRefreshEnabled(v);
                try { localStorage.setItem("reports_auto_refresh_enabled", v ? "1" : "0"); } catch {}
              }}
            />
            Auto refresh
          </label>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Interval (s):</span>
            <input
              type="number"
              min={5}
              step={5}
              value={refreshInterval}
              onChange={(e) => {
                const v = Number(e.target.value || 0);
                const safe = Number.isNaN(v) ? 30 : Math.max(5, Math.floor(v));
                setRefreshInterval(safe);
                try { localStorage.setItem("reports_refresh_interval_seconds", String(safe)); } catch {}
              }}
              className="w-20 input input-sm"
            />
          </label>
          <button className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition">
            <Download className="w-4 h-4" />
            Export PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="kpi-card">
          <h3 className="text-sm font-medium text-muted-foreground mb-4">Patient Distribution by Ward</h3>
          {wardPatientData.some((d) => d.value > 0) ? (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie data={wardPatientData.filter((d) => d.value > 0)} cx="50%" cy="50%" outerRadius={100} dataKey="value" label={({ name, value }) => `${name}: ${value}`}>
                  {wardPatientData.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
              </PieChart>
            </ResponsiveContainer>
          ) : wardResponseData.some((r) => r.responses > 0) ? (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={wardResponseData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
                  <Bar dataKey="responses" fill="hsl(var(--primary))" name="Responses" radius={[4,4,0,0]} />
                </BarChart>
              </ResponsiveContainer>
              <div className="text-xs text-muted-foreground mt-3">
                {wardResponseData.map(w => (
                  <div key={w.name}>{w.name}: {w.responses} responses</div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground py-12 text-center">No patient data</p>
          )}
        </div>

        <div className="kpi-card">
          <h3 className="text-sm font-medium text-muted-foreground mb-4">Code Blue Summary</h3>
          <div className="space-y-4">
            <div className="flex justify-between items-center p-3 rounded-lg bg-muted/50">
              <span className="text-sm">Total Events</span>
              <span className="font-bold">{codeBlueEvents.length}</span>
            </div>
            <div className="flex justify-between items-center p-3 rounded-lg bg-muted/50">
              <span className="text-sm">Average Response</span>
              <span className="font-bold">{totalEmergencies > 0 ? `${(allResponses.reduce((s, r) => s + (r.responseMinutes || 0), 0) / totalEmergencies).toFixed(1)} min` : "N/A"}</span>
            </div>
            <div className="flex justify-between items-center p-3 rounded-lg bg-muted/50">
              <span className="text-sm">Under 3 min</span>
              <span className="font-bold text-success">{allResponses.filter((r) => (r.responseMinutes || 0) <= 3).length}</span>
            </div>
            <div className="flex justify-between items-center p-3 rounded-lg bg-muted/50">
              <span className="text-sm">Over 3 min</span>
              <span className="font-bold text-destructive">{allResponses.filter((r) => (r.responseMinutes || 0) > 3).length}</span>
            </div>
            <div className="flex justify-between items-center p-3 rounded-lg bg-muted/50">
              <span className="text-sm">Avg Satisfaction</span>
              <span className="font-bold">{feedback.length > 0 ? `${(feedback.reduce((s, f) => s + f.satisfaction, 0) / feedback.length).toFixed(1)}/5` : "N/A"}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
