import { useState, useEffect, useRef } from "react";
import { useAlerts, usePatients, useWards } from "@/hooks/useDatabase";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AlertTriangle, Bell, Info, CheckCircle, Volume2, VolumeX, Filter } from "lucide-react";
import { toast } from "sonner";

const PRIORITIES = ["all", "critical", "warning", "info"] as const;

export default function AlertsNotifications() {
  const { alerts, refetch } = useAlerts();
  const { patients } = usePatients();
  const { wards } = useWards();
  const { user } = useAuth();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [priorityFilter, setPriorityFilter] = useState<typeof PRIORITIES[number]>("all");
  const prevCountRef = useRef(alerts.length);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // new alert form state
  const [newAlertPatient, setNewAlertPatient] = useState<string>("" );
  const [newAlertWardName, setNewAlertWardName] = useState<string>("");
  const [newAlertType, setNewAlertType] = useState<string>("critical");

  useEffect(() => {
    audioRef.current = new Audio("data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQ==");
    audioRef.current.volume = 0.5;
  }, []);

  // Real-time toast + sound for new alerts
  useEffect(() => {
    if (alerts.length > prevCountRef.current) {
      const newAlerts = alerts.slice(0, alerts.length - prevCountRef.current);
      newAlerts.forEach((alert) => {
        const isCritical = alert.alert_type === "critical";
        toast[isCritical ? "error" : alert.alert_type === "warning" ? "warning" : "info"](alert.message, {
          duration: isCritical ? 10000 : 5000,
          description: `${alert.alert_type.toUpperCase()} alert`,
        });
        if (isCritical && soundEnabled && audioRef.current) {
          audioRef.current.play().catch(() => {});
        }
      });
    }
    prevCountRef.current = alerts.length;
  }, [alerts, soundEnabled]);

  const createAlert = async () => {
    if (!newAlertPatient || !newAlertWardName) {
      toast.error("Please select patient and ward");
      return;
    }
    try {
      const patientName = patients.find(p => p.id === newAlertPatient)?.full_name || "";
      const { error } = await supabase.from("alerts").insert([{
        alert_type: newAlertType,
        message: `${newAlertType.charAt(0).toUpperCase() + newAlertType.slice(1)}: ${patientName || newAlertPatient} in ${newAlertWardName}`,
        patient_id: newAlertPatient,
        ward_name: newAlertWardName,
        alert_time: new Date().toISOString(),
      }]);
      if (error) {
        // If creating with all fields fails, try with just core fields
        if (error.message.includes("column")) {
          const { error: fallbackError } = await supabase.from("alerts").insert([{
            alert_type: newAlertType,
            message: `${newAlertType.charAt(0).toUpperCase() + newAlertType.slice(1)}: ${patientName || newAlertPatient} in ${newAlertWardName}`,
          }]);
          if (fallbackError) throw fallbackError;
          toast.success("Alert created (⚠️ Apply migration for full tracking)");
        } else {
          throw error;
        }
      } else {
        toast.success("Alert created successfully");
      }
      setNewAlertPatient("");
      setNewAlertWardName("");
      setNewAlertType("critical");
      refetch();
    } catch (err: any) {
      toast.error(`Failed to create alert: ${err.message}`);
    }
  };

  const markArrived = async (id: string) => {
    try {
      const { error } = await supabase.from("alerts").update({
        nurse_arrival_time: new Date().toISOString(),
      }).eq("id", id);
      if (error) throw error;
      refetch();
    } catch (err: any) {
      toast.error(`Could not mark arrival: ${err.message}`);
    }
  };

  const acknowledge = async (id: string) => {
    await supabase.from("alerts").update({ acknowledged: true, acknowledged_by: user?.id }).eq("id", id);
    refetch();
  };

  const icon = (type: string) => {
    if (type === "critical") return <AlertTriangle className="w-4 h-4 text-destructive" />;
    if (type === "warning") return <Bell className="w-4 h-4 text-warning" />;
    return <Info className="w-4 h-4 text-info" />;
  };

  const priorityColor = (type: string) => {
    if (type === "critical") return "status-critical";
    if (type === "warning") return "status-warning";
    return "bg-info/10 text-info border border-info/20";
  };

  const filteredAlerts = priorityFilter === "all" ? alerts : alerts.filter(a => a.alert_type === priorityFilter);
  const unacknowledged = alerts.filter((a) => !a.acknowledged).length;
  const criticalCount = alerts.filter(a => a.alert_type === "critical" && !a.acknowledged).length;

  return (
    <div>
      <div className="page-header flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="page-title">Alerts & Notifications</h1>
          <p className="page-description">Real-time warnings and system notifications — {unacknowledged} unacknowledged{criticalCount > 0 && `, ${criticalCount} critical`}</p>
        </div>
        <div className="flex items-center gap-3">
          {/* Priority filter */}
          <div className="flex items-center gap-2 bg-card border rounded-lg px-3 py-2">
            <Filter className="w-4 h-4 text-muted-foreground" />
            {PRIORITIES.map(p => (
              <button key={p} onClick={() => setPriorityFilter(p)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors capitalize ${priorityFilter === p ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>
                {p}
              </button>
            ))}
          </div>
          {/* Sound toggle */}
          <button onClick={() => setSoundEnabled(!soundEnabled)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${soundEnabled ? "text-success border-success/30 bg-success/5" : "text-muted-foreground border-input"}`}>
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {soundEnabled ? "Sound On" : "Sound Off"}
          </button>
        </div>
      </div>

      {/* Create alert */}
      <div className="kpi-card mb-6">
        <h3 className="text-sm font-medium mb-2">Create Alert</h3>
        <div className="flex flex-wrap gap-2 items-end">
          <select
            aria-label="Select patient"
            value={newAlertPatient}
            onChange={e => setNewAlertPatient(e.target.value)}
            className="px-3 py-2 border rounded-lg text-sm"
          >
            <option value="">Select patient</option>
            {patients.map(p => (
              <option key={p.id} value={p.id}>{p.full_name || p.patient_code}</option>
            ))}
          </select>
          <div>
            <input
              placeholder="Ward name"
              list="wards-list"
              value={newAlertWardName}
              onChange={e => setNewAlertWardName(e.target.value)}
              className="px-3 py-2 border rounded-lg text-sm"
            />
            <datalist id="wards-list">
              {wards.map(w => (
                <option key={w.id} value={w.name} />
              ))}
              {wards.length === 0 && ["Emergency","ICU","General","Pediatrics","Surgery"].map(w => (
                <option key={w} value={w} />
              ))}
            </datalist>
          </div>
          <select
            value={newAlertType}
            onChange={e => setNewAlertType(e.target.value)}
            className="px-3 py-2 border rounded-lg text-sm"
          >
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>
          <button type="button" onClick={createAlert}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:opacity-90 transition"
            disabled={!newAlertPatient || !newAlertWardName}
          >
            Create Alert
          </button>
        </div>
      </div>

      {/* Priority summary cards */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { type: "critical", label: "Critical", count: alerts.filter(a => a.alert_type === "critical" && !a.acknowledged).length, cls: "status-critical" },
          { type: "warning", label: "Warning", count: alerts.filter(a => a.alert_type === "warning" && !a.acknowledged).length, cls: "status-warning" },
          { type: "info", label: "Info", count: alerts.filter(a => a.alert_type === "info" && !a.acknowledged).length, cls: "bg-info/10 text-info border border-info/20" },
        ].map(s => (
          <div key={s.type} className={`kpi-card flex items-center gap-3 ${s.cls} border`}>
            {icon(s.type)}
            <div>
              <p className="text-2xl font-bold">{s.count}</p>
              <p className="text-xs opacity-80">{s.label} unacknowledged</p>
            </div>
          </div>
        ))}
      </div>

      {filteredAlerts.length === 0 ? (
        <div className="kpi-card text-center py-12">
          <p className="text-muted-foreground">No {priorityFilter !== "all" ? priorityFilter : ""} alerts at this time</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAlerts.map((alert) => (
            <div key={alert.id}
              className={`kpi-card flex items-start gap-4 ${alert.acknowledged ? "opacity-60" : ""} ${!alert.acknowledged && alert.alert_type === "critical" ? "border-destructive/30 shadow-destructive/10 shadow-md" : ""}`}>
              <div className="mt-0.5">{icon(alert.alert_type)}</div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full uppercase ${priorityColor(alert.alert_type)}`}>
                    {alert.alert_type}
                  </span>
                </div>
                {/* emergency specific info */}
                {alert.patient_id && (
                  <p className="text-xs">Patient: {patients.find(p => p.id === alert.patient_id)?.full_name || alert.patient_id}</p>
                )}
                {alert.ward_name && (
                  <p className="text-xs">Ward: {alert.ward_name}</p>
                )}
                <p className="text-sm font-medium">{alert.message}</p>
                <p className="text-xs text-muted-foreground mt-1"><span className="font-medium">Alert time:</span> {new Date(alert.alert_time || alert.created_at).toLocaleString()}</p>
                {alert.nurse_arrival_time && (
                  <p className="text-xs mt-1">Arrived: {new Date(alert.nurse_arrival_time).toLocaleString()}</p>
                )}
                {alert.response_time_minutes != null && (
                  <p className="text-xs mt-1">Response: {alert.response_time_minutes.toFixed(1)} min</p>
                )}
                <p className="text-xs mt-1">Status: {alert.status}</p>
              </div>
              {!alert.acknowledged && (user?.role === "admin" || user?.role === "emergency") && (
                <button type="button" onClick={() => acknowledge(alert.id)}
                  className="shrink-0 text-xs px-3 py-1.5 rounded-lg border border-input hover:bg-muted transition text-muted-foreground hover:text-foreground">
                  Acknowledge
                </button>
              )}
              {(!alert.nurse_arrival_time && !alert.acknowledged && user?.role === "nurse") && (
                <button type="button" onClick={() => markArrived(alert.id)}
                  className="shrink-0 text-xs px-3 py-1.5 rounded-lg border border-input hover:bg-muted transition text-muted-foreground hover:text-foreground">
                  Mark Arrived
                </button>
              )}              {alert.acknowledged && <CheckCircle className="w-4 h-4 text-success shrink-0 mt-1" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
