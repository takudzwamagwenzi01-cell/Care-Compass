import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useWards } from "@/hooks/useDatabase";
import { Settings, Users, Bell, Database, Zap, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";

type Profile = Tables<"profiles">;
type UserRoleRow = Tables<"user_roles">;

interface UserWithRole extends Profile {
  role: string;
}

export default function AdminSettings() {
  const { user } = useAuth();
  const { wards } = useWards();
  const [users, setUsers] = useState<UserWithRole[]>([]);
  const [thresholds, setThresholds] = useState<Record<string, number>>({});
  const [codeBlueTarget, setCodeBlueTarget] = useState("3");
  const [escalationMinutes, setEscalationMinutes] = useState("5");

  useEffect(() => {
    // Initialize thresholds from wards
    const t: Record<string, number> = {};
    wards.forEach((w) => { t[w.id] = w.safe_ratio_threshold; });
    setThresholds(t);
  }, [wards]);

  useEffect(() => {
    // Fetch users with roles
    const fetchUsers = async () => {
      const { data: profiles } = await supabase.from("profiles").select("*");
      const { data: roles } = await supabase.from("user_roles").select("*");

      if (profiles && roles) {
        const roleMap = Object.fromEntries(roles.map((r) => [r.user_id, r.role]));
        setUsers(profiles.map((p) => ({ ...p, role: roleMap[p.user_id] || "nurse" })));
      }
    };
    fetchUsers();

    // Fetch escalation threshold
    const fetchSettings = async () => {
      const { data } = await (supabase.from("system_settings" as any).select("*").eq("key", "code_blue_escalation_minutes").single() as any);
      if (data) setEscalationMinutes(data.value);
    };
    fetchSettings();
  }, []);

  const updateThreshold = async (wardId: string, value: number) => {
    setThresholds((p) => ({ ...p, [wardId]: value }));
    await supabase.from("wards").update({ safe_ratio_threshold: value }).eq("id", wardId);
  };

  const updateUserRole = async (userId: string, newRole: string) => {
    await supabase.from("user_roles").update({ role: newRole as any }).eq("user_id", userId);
    setUsers((prev) => prev.map((u) => u.user_id === userId ? { ...u, role: newRole } : u));
  };

  const updateEscalationThreshold = async (value: string) => {
    setEscalationMinutes(value);
    await (supabase.from("system_settings" as any) as any).update({ value }).eq("key", "code_blue_escalation_minutes");
  };

  const deleteAllPatients = async () => {
    const confirmed = window.confirm(
      "⚠️ HARD DELETE ALL: This will permanently remove ALL patient data from the system including all alerts, feedback, and events. This action CANNOT be undone. Are you sure?"
    );
    if (!confirmed) return;

    try {
      const { data: allPatients, error: fetchError } = await supabase.from("patients").select("id");
      if (fetchError || !allPatients || allPatients.length === 0) {
        toast.info("No patient records to delete");
        return;
      }

      const ids = allPatients.map((p: any) => p.id);
      const total = ids.length;
      let successCount = 0;
      let failedCount = 0;
      
      // Hard delete cascade for each patient
      for (const id of ids) {
        try {
          // Delete all related records (with error checking)
          const deleteRelated = async (table: string, searchField: string) => {
            const { error, count } = await supabase
              .from(table)
              .delete()
              .eq(searchField, id)
              .select("id", { count: "exact" });
            
            if (error) {
              // If table or column doesn't exist, skip it gracefully (migration not applied)
              if (error.message.includes("does not exist") || error.message.includes("Could not find the table")) {
                console.warn(`[ADMIN DELETE] Table ${table} or column ${searchField} doesn't exist - skipping`);
                return;
              }
              console.error(`[ADMIN DELETE] Error deleting from ${table} for patient ${id}:`, error);
              throw new Error(`Failed to delete from ${table}: ${error.message}`);
            }
            console.log(`[ADMIN DELETE] Deleted ${count || 0} records from ${table}`);
          };

          await deleteRelated("alerts", "patient_id");
          await deleteRelated("code_blue_events", "patient_id");
          await deleteRelated("patient_feedback", "patient_id");
          await deleteRelated("emergency_responses", "patient_id");
          
          // Hard delete the patient record
          const { error, count } = await supabase
            .from("patients")
            .delete()
            .eq("id", id)
            .select("id", { count: "exact" });
          
          if (error) {
            failedCount++;
            console.error(`[ADMIN DELETE] Hard delete failed for patient ${id}:`, error);
          } else if (!count || count === 0) {
            failedCount++;
            console.error(`[ADMIN DELETE] Patient ${id} delete returned 0 rows`);
          } else {
            successCount++;
            console.log(`[ADMIN DELETE] Patient ${id} deleted successfully`);
          }
        } catch (err: any) {
          failedCount++;
          console.error(`Cascade hard delete error for patient ${id}:`, err);
        }
      }
      
      // Wait for database propagation
      await new Promise(resolve => setTimeout(resolve, 500));
      
      if (failedCount === 0) {
        toast.success(`✓ All ${successCount} patient records and associated data permanently deleted from system. Refresh the page to see changes.`);
      } else {
        toast.error(`Hard deleted ${successCount} of ${total} patients. ${failedCount} records could not be permanently deleted.`);
      }
    } catch (err: any) {
      console.error("Bulk hard delete error:", err);
      toast.error(`Hard delete failed: ${err?.message || "Unknown error"}`);
    }
  };

  const runRefreshKPIs = async () => {
    try {
      const today = new Date().toISOString().split('T')[0];
      const { error } = await supabase.rpc("refresh_kpi_reports", { p_report_date: today });
      if (error) {
        if (error.message.includes("Could not find the function")) {
          toast.warning("KPI refresh function not available in this environment");
        } else {
          throw error;
        }
      } else {
        toast.success("KPI refresh executed successfully");
      }
    } catch (err: any) {
      if (err?.message?.includes("Could not find the function")) {
        toast.warning("KPI refresh function still not configured");
      } else {
        toast.error(`KPI refresh failed: ${err?.message || err}`);
      }
    }
  };

  const runEscalationNow = async () => {
    try {
      const minutes = Number(escalationMinutes) || 5;
      const { error } = await supabase.rpc("escalate_overdue_code_blue", { threshold_minutes: minutes });
      if (error) {
        if (error.message.includes("Could not find the function")) {
          toast.warning("Escalation function not available in this environment");
        } else {
          throw error;
        }
      } else {
        toast.success("Escalation check executed — alerts created if needed");
      }
    } catch (err: any) {
      if (err?.message?.includes("Could not find the function")) {
        toast.warning("Escalation function still not configured");
      } else {
        toast.error(`Escalation run failed: ${err?.message || err}`);
      }
    }
  };

  if (user?.role !== "admin") {
    return (
      <div className="kpi-card text-center py-12">
        <p className="text-destructive font-medium">Access Denied</p>
        <p className="text-sm text-muted-foreground mt-2">Only administrators can access this page.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Admin & System Configuration</h1>
        <p className="page-description">System control, thresholds, and user management</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="kpi-card">
          <div className="flex items-center gap-2 mb-4">
            <Settings className="w-4 h-4 text-muted-foreground" />
            <h3 className="font-medium">Safe Ratio Thresholds</h3>
          </div>
          <div className="space-y-3">
            {wards.map((ward) => (
              <div key={ward.id} className="flex items-center justify-between">
                <label className="text-sm">{ward.name} Ward</label>
                <input
                  type="number"
                  value={thresholds[ward.id] || ward.safe_ratio_threshold}
                  onChange={(e) => updateThreshold(ward.id, Number(e.target.value))}
                  className="w-24 px-3 py-1.5 rounded-lg border border-input bg-background text-sm text-center focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="kpi-card">
          <div className="flex items-center gap-2 mb-4">
            <Bell className="w-4 h-4 text-muted-foreground" />
            <h3 className="font-medium">Alert Configuration</h3>
          </div>
          <div className="space-y-4">
            <div>
              <label className="text-sm text-muted-foreground block mb-1.5">Code Blue Target Response (minutes)</label>
              <input
                type="number"
                value={codeBlueTarget}
                onChange={(e) => setCodeBlueTarget(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div>
              <label className="text-sm text-muted-foreground block mb-1.5">
                <Zap className="w-3.5 h-3.5 inline mr-1" />
                Auto-Escalation Threshold (minutes without response)
              </label>
              <input
                type="number"
                value={escalationMinutes}
                onChange={(e) => updateEscalationThreshold(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <p className="text-xs text-muted-foreground mt-1">Code Blue events without a response within this time will be auto-escalated with a critical alert.</p>
            </div>
            <div className="space-y-2">
              {["Nurse shortage alerts", "Code Blue delay alerts", "High patient load alerts"].map((rule) => (
                <label key={rule} className="flex items-center gap-3 text-sm">
                  <input type="checkbox" defaultChecked className="rounded border-input" />
                  {rule}
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="kpi-card lg:col-span-2">
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-4 h-4 text-muted-foreground" />
            <h3 className="font-medium">User Management</h3>
          </div>
          <div className="space-y-3">
            {users.map((u) => (
              <div key={u.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                <div>
                  <p className="text-sm font-medium">{u.full_name || "Unnamed"}</p>
                  <p className="text-xs text-muted-foreground">{u.email}</p>
                </div>
                <select
                  value={u.role}
                  onChange={(e) => updateUserRole(u.user_id, e.target.value)}
                  className="text-xs px-2 py-1 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="admin">Admin</option>
                  <option value="nurse">Nurse</option>
                  <option value="doctor">Doctor</option>
                  <option value="emergency">Emergency</option>
                </select>
              </div>
            ))}
            {users.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">No users found</p>
            )}
          </div>
        </div>
        <div className="kpi-card lg:col-span-2">
          <div className="flex items-center gap-2 mb-4">
            <Trash2 className="w-4 h-4 text-destructive" />
            <h3 className="font-medium">Data Management</h3>
          </div>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Permanently remove all patient records from the system</p>
            <button
              onClick={deleteAllPatients}
              className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg text-sm font-medium hover:opacity-90 transition"
            >
              Delete All Patient Data
            </button>
            <div className="flex items-center gap-3 mt-3">
              <button
                onClick={runRefreshKPIs}
                className="px-3 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:opacity-90 transition flex items-center gap-2"
              >
                <Database className="w-4 h-4" />
                Run KPI Refresh
              </button>
              <button
                onClick={runEscalationNow}
                className="px-3 py-2 bg-warning text-warning-foreground rounded-lg text-sm font-medium hover:opacity-90 transition flex items-center gap-2"
              >
                <Zap className="w-4 h-4" />
                Run Escalation Now
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
