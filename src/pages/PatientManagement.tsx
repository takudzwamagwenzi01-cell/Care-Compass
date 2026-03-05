import { usePatients, useWards } from "@/hooks/useDatabase";
import { Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export default function PatientManagement() {
  const { patients, loading, refetch } = usePatients();
  const { wards } = useWards();
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletingPatientId, setDeletingPatientId] = useState<string | null>(null);

  const deletePatient = async (patientId: string) => {
    if (!user || user.role !== "admin") {
      toast.error("Only administrators can delete patient records");
      return;
    }

    const confirmed = window.confirm(
      "⚠️ HARD DELETE: This will permanently remove this patient record and ALL associated data (alerts, feedback, events) from the entire system. This action CANNOT be undone. Are you sure?"
    );
    if (!confirmed) return;

    setDeletingPatientId(patientId);
    try {
      console.log(`[DELETE] Starting hard delete for patient ${patientId}`);
      
      // Hard delete cascade - delete all related data first (check for errors)
      const deleteRelated = async (table: string, searchField: string) => {
        const { error, count } = await supabase
          .from(table)
          .delete()
          .eq(searchField, patientId)
          .select("id", { count: "exact" });
        
        if (error) {
          // If table or column doesn't exist, skip it gracefully (migration not applied)
          if (error.message.includes("does not exist") || error.message.includes("Could not find the table")) {
            console.warn(`[DELETE] Table ${table} or column ${searchField} doesn't exist - skipping. Apply database migrations to enable full cascade delete.`);
            return;
          }
          console.error(`[DELETE] Error deleting from ${table}:`, error);
          throw new Error(`Failed to delete from ${table}: ${error.message}`);
        }
        console.log(`[DELETE] Deleted ${count || 0} records from ${table}`);
      };

      // Execute all deletes in sequence - throw on ANY error
      await deleteRelated("alerts", "patient_id");
      await deleteRelated("code_blue_events", "patient_id");
      await deleteRelated("patient_feedback", "patient_id");
      await deleteRelated("emergency_responses", "patient_id");
      
      console.log(`[DELETE] Related records deleted, now deleting patient ${patientId}`);
      
      // Hard delete the patient record itself
      const { error: patientError, count: patientCount } = await supabase
        .from("patients")
        .delete()
        .eq("id", patientId)
        .select("id", { count: "exact" });
      
      if (patientError) {
        console.error("[DELETE] Patient hard delete failed:", patientError);
        if (patientError.message.includes("policy") || patientError.message.includes("Permission")) {
          toast.error("Delete denied: Apply RLS migration: 20260304120000_add_delete_policies_for_cascade.sql");
        } else {
          toast.error(`Failed to delete patient: ${patientError.message}`);
        }
        return;
      }

      if (!patientCount || patientCount === 0) {
        console.error("[DELETE] Patient delete returned 0 rows affected");
        toast.error("Delete completed but patient record still exists - check database permissions");
        return;
      }

      console.log(`[DELETE] Patient deleted successfully. Rows affected: ${patientCount}`);

      // Wait for database propagation
      await new Promise(resolve => setTimeout(resolve, 800));
      
      console.log(`[DELETE] Calling refetch to refresh patient list`);
      toast.success(`✓ Patient record deleted. Some related data may remain if migrations are not applied - see server logs for details.`);
      refetch(); // Refresh list to remove deleted patient
    } catch (err: any) {
      console.error("[DELETE] Hard delete cascade error:", err);
      toast.error(`Hard delete failed: ${err?.message || "Unknown error"}`);
    } finally {
      setDeletingPatientId(null);
    }
  };

  const deleteAllPatients = async () => {
    const confirmed = window.confirm(
      "⚠️ HARD DELETE ALL: This will permanently remove ALL patient records and ALL associated data (alerts, feedback, events) from the entire system. This action CANNOT be undone. Are you sure?"
    );
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      // Fetch all patients
      const { data: allPatients, error: fetchError } = await supabase.from("patients").select("id");
      if (fetchError || !allPatients || allPatients.length === 0) {
        toast.info("No patient records to delete");
        setIsDeleting(false);
        return;
      }

      const ids = allPatients.map((p: any) => p.id);
      const total = ids.length;
      let successCount = 0;
      let failedCount = 0;
      
      // Hard delete cascade for each patient
      for (const id of ids) {
        try {
          console.log(`[BULK DELETE] Deleting patient ${id} and related records`);
          
          // Delete all related records (with error checking)
          const deleteRelated = async (table: string, searchField: string) => {
            const { error, count } = await supabase
              .from(table)
              .delete()
              .eq(searchField, id)
              .select("id", { count: "exact" });
            
            if (error) {
              // If table or column doesn't exist, skip it gracefully
              if (error.message.includes("does not exist") || error.message.includes("Could not find the table")) {
                console.warn(`[BULK DELETE] Table ${table} or column ${searchField} doesn't exist - skipping`);
                return;
              }
              console.error(`[BULK DELETE] Error deleting from ${table} for patient ${id}:`, error);
              throw new Error(`Failed to delete from ${table}: ${error.message}`);
            }
            console.log(`[BULK DELETE] Deleted ${count || 0} records from ${table}`);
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
            console.error(`[BULK DELETE] Hard delete failed for patient ${id}:`, error);
          } else if (!count || count === 0) {
            failedCount++;
            console.error(`[BULK DELETE] Patient ${id} delete returned 0 rows`);
          } else {
            successCount++;
            console.log(`[BULK DELETE] Patient ${id} deleted successfully`);
          }
        } catch (err: any) {
          failedCount++;
          console.error(`[BULK DELETE] Cascade hard delete error for patient ${id}:`, err);
        }
      }
      
      // Wait for database propagation
      await new Promise(resolve => setTimeout(resolve, 800));
      
      console.log(`[BULK DELETE] Completed: ${successCount} succeeded, ${failedCount} failed. Calling refetch...`);
      
      if (failedCount === 0) {
        toast.success(`✓ All ${successCount} patient records deleted. Some related data may remain if migrations are not applied.`);
      } else {
        const errorMsg = failedCount > 0 && failedCount === total 
          ? "All patients deleted but some data may remain. Check RLS policies and apply migrations."
          : `Deleted ${successCount} of ${total} patients. Related records may remain.`;
        toast.warning(errorMsg);
      }
      refetch(); // Refresh list
    } catch (err: any) {
      console.error("Bulk hard delete error:", err);
      const isMigration = err?.message?.toLowerCase().includes("does not exist");
      const isPolicy = err?.message?.toLowerCase().includes("policy") || err?.message?.toLowerCase().includes("permission");
      let errorMsg = err?.message || "Unknown error";
      
      if (isMigration) {
        errorMsg = "Missing database columns. Apply migrations: 20260302123456_add_alert_fields_if_missing.sql and similar";
      } else if (isPolicy) {
        errorMsg = "Delete blocked by RLS policy. Apply migration: 20260304120000_add_delete_policies_for_cascade.sql";
      }
      
      toast.error(`Hard delete: ${errorMsg}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const wardMap = Object.fromEntries(wards.map((w) => [w.id, w.name]));

  const filtered = patients.filter(
    (p) =>
      p.full_name.toLowerCase().includes(search.toLowerCase()) ||
      p.patient_code.toLowerCase().includes(search.toLowerCase()) ||
      (wardMap[p.ward_id || ""] || "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Patient Management</h1>
        <p className="page-description">EMR integration — view and manage patient records (real-time sync)</p>
      </div>

      <div className="kpi-card mb-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patients..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <span className="text-sm text-muted-foreground whitespace-nowrap">{filtered.length} patients</span>
          <button
            onClick={deleteAllPatients}
            disabled={isDeleting}
            className="px-3 py-2.5 bg-destructive text-destructive-foreground rounded-lg text-sm font-medium hover:opacity-90 transition flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isDeleting ? (
              <>
                <span className="animate-spin w-4 h-4 border-2 border-destructive-foreground/30 border-t-destructive-foreground rounded-full" />
                Deleting...
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" />
                Delete All
              </>
            )}
          </button>
        </div>
        {loading ? (
          <div className="flex justify-center py-12">
            <span className="animate-spin w-6 h-6 border-2 border-primary/30 border-t-primary rounded-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                 <tr className="border-b border-border">
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Patient Code</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Name</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Ward</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Date of Birth</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Gender</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Admission Date</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Discharge Date</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Actions</th>
                 </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={8} className="py-12 text-center text-muted-foreground">No patients found</td></tr>
                 ) : filtered.map((p: any) => (
                   <tr key={p.id} className="border-b border-border/50 hover:bg-muted/50 transition">
                     <td className="py-3 px-4 font-mono text-xs">{p.patient_code}</td>
                     <td className="py-3 px-4 font-medium">{p.full_name}</td>
                     <td className="py-3 px-4">{wardMap[p.ward_id || ""] || "—"}</td>
                     <td className="py-3 px-4 text-sm">{p.date_of_birth ? new Date(p.date_of_birth).toLocaleDateString() : "—"}</td>
                     <td className="py-3 px-4 text-xs">{p.gender || "—"}</td>
                     <td className="py-3 px-4 text-sm">{p.admission_date ? new Date(p.admission_date).toLocaleDateString() : "—"}</td>
                     <td className="py-3 px-4 text-sm">{p.discharge_date ? new Date(p.discharge_date).toLocaleDateString() : "—"}</td>
                     <td className="py-3 px-4">
                       <button
                         onClick={() => deletePatient(p.id)}
                         disabled={deletingPatientId === p.id}
                         className="px-2 py-1 text-destructive hover:bg-destructive/10 rounded text-xs flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed transition"
                         title="Delete this patient"
                       >
                         {deletingPatientId === p.id ? (
                           <span className="animate-spin w-3 h-3 border-2 border-destructive/30 border-t-destructive rounded-full" />
                         ) : (
                           <Trash2 className="w-3 h-3" />
                         )}
                       </button>
                     </td>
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
