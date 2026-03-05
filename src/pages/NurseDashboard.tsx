import { useState } from "react";
import { useAlerts, usePatients, useWards } from "@/hooks/useDatabase";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AlertTriangle, Clock, CheckCircle, Users } from "lucide-react";
import { toast } from "sonner";

export default function NurseDashboard() {
  const { alerts, refetch } = useAlerts();
  const { patients } = usePatients();
  const { wards } = useWards();
  const { user } = useAuth();
  const [respondingTo, setRespondingTo] = useState<string | null>(null);

  // Filter for active unacknowledged alerts (emergencies/critical)
  const activeEmergencies = alerts.filter(
    (a) => !a.acknowledged && a.alert_type === "critical"
  );

  const wardMap = Object.fromEntries(wards.map((w) => [w.id, w.name]));

  const handleResponded = async (alertId: string, alertTime: string | null, createdAt: string | null) => {
    if (!user || user.role !== "doctor") {
      toast.error("Only doctors can respond to alerts");
      return;
    }

    setRespondingTo(alertId);
    try {
      const responseTime = new Date().toISOString();

      // Prefer explicit alert_time, fallback to created_at, then now
      let baseIso = alertTime || createdAt || new Date().toISOString();
      // Protect against placeholder strings like "N/A"
      if (baseIso === "N/A") baseIso = createdAt || new Date().toISOString();

      let alertTimeDate = new Date(baseIso);
      const responseDate = new Date(responseTime);

      // If parsing failed, fall back to created_at or now
      if (isNaN(alertTimeDate.getTime())) {
        alertTimeDate = createdAt ? new Date(createdAt) : new Date();
      }

      // Calculate response time in minutes (float precision) and clamp non-sensical values
      let diffMs = responseDate.getTime() - alertTimeDate.getTime();
      if (isNaN(diffMs) || diffMs < 0) diffMs = 0;
      const rawResponseMinutes = parseFloat((diffMs / (1000 * 60)).toFixed(2));

      // If responseMinutes is implausibly large (e.g., > 24 hours), treat as missing/invalid
      const MAX_REASONABLE_MINUTES = 24 * 60; // 1440 minutes
      const suspect = rawResponseMinutes > MAX_REASONABLE_MINUTES;
      const responseMinutes = suspect ? null : rawResponseMinutes;

      // Categorize response as fast (< 3 min) or slow (>= 3 min)
      const responseCategory = responseMinutes != null && responseMinutes < 3 ? "fast" : "slow";

      // Update alert with full response data
      // This includes: acknowledged status, who responded, when they arrived, response time, and category
      const updatePayload: any = {
        acknowledged: true,
        acknowledged_by: user.id,
        nurse_arrival_time: responseTime,
        status: "resolved",
      };
      if (responseMinutes != null) {
        updatePayload.response_time_minutes = responseMinutes;
        updatePayload.response_category = responseCategory;
      }

      const { error } = await supabase.from("alerts").update(updatePayload).eq("id", alertId);

      if (error) {
        // If update fails due to missing columns, fall back to basic update
        if (error.message.includes("column")) {
          const { error: fallbackError } = await supabase
            .from("alerts")
            .update({
              acknowledged: true,
              acknowledged_by: user.id,
            })
            .eq("id", alertId);
          
          if (fallbackError) throw fallbackError;
          
          if (responseMinutes == null) {
            toast.success("Response recorded. Alert time missing or invalid — response time not recorded. ⚠️ Apply database migration to persist response metrics");
          } else {
            toast.success(`Response recorded: ${responseMinutes.toFixed(2)} minutes (${responseCategory === "fast" ? "Fast" : "Slow"})\n⚠️ Apply database migration to persist response metrics`);
          }
        } else {
          throw error;
        }
      } else {
        const categoryLabel = responseCategory === "fast" ? "Fast" : "Slow";
        if (responseMinutes == null) {
          toast.success("✓ Response recorded. Alert time missing or invalid — response time not recorded.");
        } else {
          toast.success(`✓ Response recorded: ${responseMinutes.toFixed(2)} minutes (${categoryLabel})`);
        }
      }
      
      refetch();
    } catch (err: any) {
      toast.error(`Failed to record response: ${err.message}`);
    } finally {
      setRespondingTo(null);
    }
  };

  const getAlertIcon = (type: string) => {
    if (type === "critical") return <AlertTriangle className="w-4 h-4 text-destructive" />;
    return <AlertTriangle className="w-4 h-4 text-warning" />;
  };

  const getTimeTriggeredText = (alertTime: string | null) => {
    if (!alertTime) return "Time unknown";
    const now = new Date();
    const triggerDate = new Date(alertTime);
    const diffMinutes = Math.round((now.getTime() - triggerDate.getTime()) / (1000 * 60));
    
    if (diffMinutes < 1) return "Just now";
    if (diffMinutes === 1) return "1 minute ago";
    if (diffMinutes < 60) return `${diffMinutes} minutes ago`;
    
    const diffHours = Math.round(diffMinutes / 60);
    if (diffHours === 1) return "1 hour ago";
    return `${diffHours} hours ago`;
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Nurse Dashboard</h1>
          <p className="page-description">
            Active emergencies — {activeEmergencies.length} awaiting response
          </p>
        </div>
      </div>

      {activeEmergencies.length === 0 ? (
        <div className="kpi-card text-center py-12">
          <CheckCircle className="w-12 h-12 text-success mx-auto mb-4 opacity-50" />
          <p className="text-muted-foreground">No active emergencies at this time</p>
        </div>
      ) : (
        <div className="space-y-3">
          {activeEmergencies.map((alert) => {
            const patient = alert.patient_id
              ? patients.find((p) => p.id === alert.patient_id)
              : null;
            const patientName = patient?.full_name || (alert as any).patient_id || "Unknown";
            const ward = (alert as any).ward_name || "Unknown Ward";
            const alertTime = (alert as any).alert_time || alert.created_at;
            const isResponding = respondingTo === alert.id;

            return (
              <div
                key={alert.id}
                className="kpi-card border-destructive/30 shadow-destructive/10 shadow-md"
              >
                <div className="flex items-start gap-4">
                  <div className="mt-0.5">{getAlertIcon(alert.alert_type)}</div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-4 mb-2">
                      <div>
                        <p className="text-sm font-medium">Patient: {patientName}</p>
                        <p className="text-xs text-muted-foreground">Ward: {ward}</p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-destructive/10 text-destructive text-xs font-medium whitespace-nowrap">
                        {alert.alert_type.toUpperCase()}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-muted-foreground mt-3">
                      <div className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>Triggered: {getTimeTriggeredText(alertTime)}</span>
                      </div>
                      <div>{new Date(alertTime).toLocaleTimeString()}</div>
                    </div>

                    <p className="text-sm mt-2">{alert.message}</p>
                  </div>

                  <button
                    onClick={() => handleResponded(alert.id, (alert as any).alert_time || null, alert.created_at || null)}
                    disabled={isResponding}
                    className="shrink-0 px-4 py-2 bg-success text-success-foreground rounded-lg text-sm font-medium hover:opacity-90 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isResponding ? "Recording..." : "Responded"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Summary stats */}
      {activeEmergencies.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
          <div className="kpi-card">
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="w-4 h-4 text-destructive" />
              <span className="text-sm text-muted-foreground">Active Emergencies</span>
            </div>
            <p className="text-3xl font-bold">{activeEmergencies.length}</p>
          </div>
          <div className="kpi-card">
            <div className="flex items-center gap-2 mb-2">
              <Clock className="w-4 h-4 text-warning" />
              <span className="text-sm text-muted-foreground">Oldest Alert</span>
            </div>
            <p className="text-sm font-medium">
              {getTimeTriggeredText(
                ((activeEmergencies[0] as any)?.alert_time || activeEmergencies[0]?.created_at) || null
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
