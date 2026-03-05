import { useEffect, useState } from "react";
import { useCodeBlueEvents, useWards, useAlerts } from "@/hooks/useDatabase";
import { supabase } from "@/integrations/supabase/client";
import { AlertTriangle, Clock, Users, CheckCircle, Zap, TrendingUp } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

export default function CodeBlueManagement() {
  const { events, loading } = useCodeBlueEvents();
  const { wards } = useWards();
  const { alerts } = useAlerts();
  const [refreshInterval, setRefreshInterval] = useState<number>(() => {
    const v = Number(localStorage.getItem("kpi_refresh_interval_seconds") || "30");
    return Number.isNaN(v) ? 30 : v;
  });
  const [persistViaRpc, setPersistViaRpc] = useState<boolean>(() => {
    const raw = localStorage.getItem("kpi_persist_via_rpc");
    if (raw === null) return true;
    return raw === "1" || raw === "true";
  });

  const wardMap = Object.fromEntries(wards.map((w) => [w.id, w.name]));
  
  // Get all responses from both code blue events and alerts (only if response_time_minutes exists)
  const allResponses = [
    ...events.filter((e) => e.response_minutes).map(e => ({ 
      responseMinutes: e.response_minutes, 
      wardId: e.ward_id 
    })),
    ...alerts.filter((a) => (a as any).response_time_minutes && a.ward_name).map(a => ({ 
      responseMinutes: (a as any).response_time_minutes, 
      wardId: a.ward_name 
    }))
  ];

  // Count total emergencies (all code blue events + all critical alerts)
  const criticalAlerts = alerts.filter(a => a.alert_type === 'critical');
  const totalEmergencies = events.length + criticalAlerts.length;

  // Categorize responses as fast (< 3 min) or slow (>= 3 min)
  const fastResponses = allResponses.filter(r => r.responseMinutes < 3);
  const slowResponses = allResponses.filter(r => r.responseMinutes >= 3);

  // Calculate average: Sum of all response times / Total number of emergencies
  const sumResponseTimes = allResponses.reduce((s, e) => s + (e.responseMinutes || 0), 0);
  const avg = totalEmergencies > 0 
    ? (sumResponseTimes / totalEmergencies).toFixed(2) 
    : "N/A";
  const fastest = allResponses.length > 0 
    ? Math.min(...allResponses.map((e) => e.responseMinutes!)) 
    : null;
  const slowest = allResponses.length > 0 
    ? Math.max(...allResponses.map((e) => e.responseMinutes!)) 
    : null;

  // Calculate waiting times: Waiting Time = Doctor Response Time - Nurse Alert Time
  const waitingTimes: number[] = [];
  alerts.forEach((a) => {
    const alertTime = (a as any).alert_time;
    const arrivalTime = (a as any).nurse_arrival_time;
    if (alertTime && arrivalTime) {
      const waitMs = new Date(arrivalTime).getTime() - new Date(alertTime).getTime();
      const waitMinutes = waitMs / (1000 * 60);
      if (waitMinutes >= 0) waitingTimes.push(waitMinutes);
    }
  });

  const avgWaitingTime = waitingTimes.length > 0
    ? (waitingTimes.reduce((s, t) => s + t, 0) / waitingTimes.length).toFixed(2)
    : "N/A";

  // Ward averages - combine both sources
  const wardAvgData: Record<string, number[]> = {};
  
  events.forEach((e) => {
    if (e.response_minutes && e.ward_id) {
      const name = wardMap[e.ward_id] || e.ward_id;
      wardAvgData[name] = wardAvgData[name] || [];
      wardAvgData[name].push(e.response_minutes);
    }
  });

  alerts.forEach((a) => {
    if ((a as any).response_time_minutes && a.ward_name) {
      wardAvgData[a.ward_name] = wardAvgData[a.ward_name] || [];
      wardAvgData[a.ward_name].push((a as any).response_time_minutes);
    }
  });

  const wardAvg = Object.entries(wardAvgData).map(([ward, times]) => ({
    ward,
    avg: +(times.reduce((s, t) => s + t, 0) / times.length).toFixed(1),
    count: times.length,
  }));

  // Auto-compute KPIs client-side and persist to `kpi_reports` when possible.
  useEffect(() => {
    let cancelled = false;

    const computeAndPersist = async () => {
      try {
        // sumResponseTimes is minutes; convert to ms for storage
        const sumMs = allResponses.reduce((s, r) => s + ((r.responseMinutes || 0) * 60 * 1000), 0);
        const avgMs = totalEmergencies > 0 ? sumMs / totalEmergencies : null;
        const today = new Date().toISOString().split("T")[0];

        // Optionally try server-side RPC first (if enabled), otherwise fallback to upsert
        if (persistViaRpc) {
          try {
            const rpcResult = await supabase.rpc("refresh_kpi_reports", { p_report_date: today });
            if ((rpcResult as any)?.error) throw (rpcResult as any).error;
            return;
          } catch (rpcErr: any) {
            console.debug("refresh_kpi_reports RPC failed, falling back to upsert:", rpcErr?.message || rpcErr);
          }
        }

        // Fallback: upsert into kpi_reports table
        const payload = { generated_by: "client", generated_at: new Date().toISOString(), source_counts: { responses: allResponses.length, emergencies: totalEmergencies } };
        const upsertRow: any = {
          report_date: today,
          avg_response_ms: avgMs,
          payload: payload,
        };
        const { error } = await supabase.from("kpi_reports").upsert([upsertRow], { onConflict: "report_date" as any });
        if (error) console.debug("kpi_reports upsert skipped:", error.message || error);
      } catch (err: any) {
        console.debug("KPI persistence skipped:", err?.message || err);
      }
    };

    // run immediately then every `refreshInterval` seconds
    computeAndPersist();
    const id = setInterval(() => { if (!cancelled) computeAndPersist(); }, Math.max(5, refreshInterval) * 1000);
    return () => { cancelled = true; clearInterval(id); };
  }, [events, alerts]);

  // Combine alerts and events for timeline
  const combinedTimeline = [
    ...events.map(e => ({
      id: e.id,
      type: 'code_blue' as const,
      wardId: e.ward_id,
      ward: wardMap[e.ward_id || ""] || "Unknown",
      triggerTime: e.trigger_time,
      responseMinutes: e.response_minutes,
      responseCategory: e.response_minutes ? (e.response_minutes < 3 ? "fast" : "slow") : null,
      outcome: e.outcome,
      teamMembers: e.team_members,
    })),
    ...alerts
      .filter(a => a.alert_type === 'critical')
      .map(a => ({
        id: a.id,
        type: 'alert' as const,
        wardId: a.ward_name,
        ward: a.ward_name || "Unknown",
        triggerTime: (a as any).alert_time || a.created_at,
        responseMinutes: (a as any).response_time_minutes,
        responseCategory: (a as any).response_category ? (a as any).response_category : (a as any).response_time_minutes ? ((a as any).response_time_minutes < 3 ? "fast" : "slow") : null,
        outcome: a.acknowledged ? 'Acknowledged' : 'Pending',
        teamMembers: [],
      }))
  ].sort((a, b) => new Date(b.triggerTime).getTime() - new Date(a.triggerTime).getTime());

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Code Blue & Emergency Management</h1>
        <p className="page-description">Emergency response timeline and performance — real-time</p>
      </div>

      <div className="mb-4 flex items-center gap-6">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={persistViaRpc}
            onChange={(e) => {
              const v = e.target.checked;
              setPersistViaRpc(v);
              try { localStorage.setItem("kpi_persist_via_rpc", v ? "1" : "0"); } catch (err) { /* ignore */ }
            }}
          />
          Persist KPI to server via `refresh_kpi_reports` RPC when available
        </label>

        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Refresh interval (s):</span>
          <input
            type="number"
            min={5}
            step={5}
            value={refreshInterval}
            onChange={(e) => {
              const v = Number(e.target.value || 0);
              const safe = Number.isNaN(v) ? 30 : Math.max(5, Math.floor(v));
              setRefreshInterval(safe);
              try { localStorage.setItem("kpi_refresh_interval_seconds", String(safe)); } catch (err) { /* ignore */ }
            }}
            className="w-20 input input-sm"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 mb-6">
        <div className="kpi-card">
          <div className="flex items-center gap-2 mb-2">
            <Clock className="w-4 h-4 text-warning" />
            <span className="text-sm text-muted-foreground">Avg Response</span>
          </div>
          <p className="text-3xl font-bold">{avg === "N/A" ? "N/A" : `${avg} min`}</p>
          <p className="text-xs text-muted-foreground mt-1">{allResponses.length} responses tracked out of {totalEmergencies} emergencies</p>
        </div>
        <div className="kpi-card">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle className="w-4 h-4 text-success" />
            <span className="text-sm text-muted-foreground">Fastest</span>
          </div>
          <p className="text-3xl font-bold text-success">{fastest !== null ? `${fastest.toFixed(2)} min` : "N/A"}</p>
        </div>
        <div className="kpi-card">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle className="w-4 h-4 text-destructive" />
            <span className="text-sm text-muted-foreground">Slowest</span>
          </div>
          <p className="text-3xl font-bold text-destructive">{slowest !== null ? `${slowest.toFixed(2)} min` : "N/A"}</p>
        </div>
        <div className="kpi-card">
          <div className="flex items-center gap-2 mb-2">
            <Zap className="w-4 h-4 text-success" />
            <span className="text-sm text-muted-foreground">Fast (&lt;3 min)</span>
          </div>
          <p className="text-3xl font-bold text-success">{fastResponses.length}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {allResponses.length > 0 ? `${((fastResponses.length / allResponses.length) * 100).toFixed(0)}% of total` : "0%"}
          </p>
        </div>
        <div className="kpi-card">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="w-4 h-4 text-destructive" />
            <span className="text-sm text-muted-foreground">Slow (≥3 min)</span>
          </div>
          <p className="text-3xl font-bold text-destructive">{slowResponses.length}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {allResponses.length > 0 ? `${((slowResponses.length / allResponses.length) * 100).toFixed(0)}% of total` : "0%"}
          </p>
        </div>
        <div className="kpi-card">
          <div className="flex items-center gap-2 mb-2">
            <Clock className="w-4 h-4 text-primary" />
            <span className="text-sm text-muted-foreground">Avg Waiting Time</span>
          </div>
          <p className="text-3xl font-bold">{avgWaitingTime === "N/A" ? "N/A" : `${avgWaitingTime} min`}</p>
          <p className="text-xs text-muted-foreground mt-1">{waitingTimes.length} alerts with both alert and response times</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="kpi-card">
          <h3 className="text-sm font-medium text-muted-foreground mb-4">Average Response by Ward</h3>
          {wardAvg.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={wardAvg}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="ward" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} unit=" min" />
                  <Tooltip 
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} 
                    formatter={(value, name) => {
                      if (name === "avg") return [`${value} min`, "Average"];
                      if (name === "count") return [value, "Responses"];
                      return [value, name];
                    }}
                  />
                  <Bar dataKey="avg" fill="hsl(var(--warning))" radius={[4, 4, 0, 0]} name="Avg (min)" />
                </BarChart>
              </ResponsiveContainer>
              <div className="text-xs text-muted-foreground mt-3">
                {wardAvg.map(w => (
                  <div key={w.ward}>{w.ward}: {w.count} responses</div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground py-12 text-center">No response data yet</p>
          )}
        </div>

        <div className="kpi-card">
          <h3 className="text-sm font-medium text-muted-foreground mb-4">Emergency Timeline</h3>
          {loading ? (
            <div className="flex justify-center py-12">
              <span className="animate-spin w-6 h-6 border-2 border-primary/30 border-t-primary rounded-full" />
            </div>
          ) : combinedTimeline.length === 0 ? (
            <p className="text-sm text-muted-foreground py-12 text-center">No emergencies recorded</p>
          ) : (
            <div className="space-y-3 max-h-[400px] overflow-y-auto">
              {combinedTimeline.map((e) => (
                <div key={e.id} className="flex items-start gap-3 p-3 rounded-lg border border-border bg-muted/30">
                  <AlertTriangle className="w-4 h-4 mt-0.5 text-destructive shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-sm font-medium">{e.ward}</span>
                        <span className="text-xs text-muted-foreground ml-2">
                          ({e.type === 'code_blue' ? 'Code Blue' : 'Alert'})
                        </span>
                      </div>
                      {e.responseMinutes ? (
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${e.responseCategory === 'fast' ? "status-safe" : "status-warning"}`}>
                          {e.responseMinutes?.toFixed(2)} min ({e.responseCategory === 'fast' ? 'Fast' : 'Slow'})
                        </span>
                      ) : (
                        <span className="text-xs font-medium px-2 py-0.5 rounded-full status-critical">Pending</span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {new Date(e.triggerTime).toLocaleString()} · {e.outcome || "In Progress"}
                    </p>
                    {e.teamMembers && e.teamMembers.length > 0 && (
                      <div className="flex items-center gap-1 mt-1">
                        <Users className="w-3 h-3 text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">{e.teamMembers.join(", ")}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
