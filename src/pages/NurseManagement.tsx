import { useNurses, useWards } from "@/hooks/useDatabase";
import { Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export default function NurseManagement() {
  const { nurses, loading, refetch } = useNurses();
  const { wards } = useWards();
  const [search, setSearch] = useState("");

  const deleteNurse = async (nurseId: string) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this nurse record? This action cannot be undone."
    );
    if (!confirmed) return;

    try {
      const { error } = await supabase.from("nurses").delete().eq("id", nurseId);
      
      if (error) {
        toast.error(`Failed to delete nurse: ${error.message}`);
      } else {
        toast.success("Nurse record has been deleted");
        refetch();
      }
    } catch (err) {
      toast.error("An error occurred while deleting the nurse record");
    }
  };

  const deleteAllNurses = async () => {
    const confirmed = window.confirm(
      "⚠️ This will permanently delete ALL nurse records. This action cannot be undone. Are you sure?"
    );
    if (!confirmed) return;

    try {
      const { data: allNurses, error: fetchError } = await supabase.from("nurses").select("id");
      if (fetchError || !allNurses || allNurses.length === 0) {
        toast.info("No nurse records to delete");
        return;
      }

      const ids = allNurses.map((n: any) => n.id);
      const { error } = await supabase.from("nurses").delete().in("id", ids);
      
      if (error) {
        toast.error(`Failed to delete nurses: ${error.message}`);
      } else {
        toast.success("All nurse records have been removed");
        refetch();
      }
    } catch (err) {
      toast.error("An error occurred while deleting nurse records");
    }
  };

  const wardMap = Object.fromEntries(wards.map((w) => [w.id, w.name]));

  const filtered = nurses.filter(
    (n) =>
      n.full_name.toLowerCase().includes(search.toLowerCase()) ||
      (wardMap[n.ward_id || ""] || "").toLowerCase().includes(search.toLowerCase())
  );

  const onDuty = nurses.filter((n) => n.shift === "Day" || n.shift === "Night").length;
  const offDuty = nurses.length - onDuty;

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Nurse Management</h1>
        <p className="page-description">Track nursing staff availability and shift schedules — real-time</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="kpi-card">
          <p className="text-sm text-muted-foreground">Total Nurses</p>
          <p className="text-3xl font-bold mt-1">{nurses.length}</p>
        </div>
        <div className="kpi-card">
          <p className="text-sm text-muted-foreground">On-Duty</p>
          <p className="text-3xl font-bold mt-1 text-success">{onDuty}</p>
        </div>
        <div className="kpi-card">
          <p className="text-sm text-muted-foreground">Off-Duty</p>
          <p className="text-3xl font-bold mt-1 text-muted-foreground">{offDuty}</p>
        </div>
      </div>

      <div className="kpi-card">
        <div className="flex items-center gap-3 mb-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search nurses..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <button
            onClick={deleteAllNurses}
            className="px-3 py-2.5 bg-destructive text-destructive-foreground rounded-lg text-sm font-medium hover:opacity-90 transition flex items-center gap-2"
          >
            <Trash2 className="w-4 h-4" />
            Delete All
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
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Nurse Code</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Name</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Ward</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Shift</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Years of Experience</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Contact Number</th>
                   <th className="text-left py-3 px-4 font-medium text-muted-foreground">Actions</th>
                 </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                   <tr><td colSpan={7} className="py-12 text-center text-muted-foreground">No nurses found</td></tr>
                 ) : filtered.map((n: any) => (
                   <tr key={n.id} className="border-b border-border/50 hover:bg-muted/50 transition">
                     <td className="py-3 px-4 font-mono text-xs">{n.nurse_code}</td>
                     <td className="py-3 px-4 font-medium">{n.full_name}</td>
                     <td className="py-3 px-4">{wardMap[n.ward_id || ""] || "—"}</td>
                     <td className="py-3 px-4">{n.shift || "—"}</td>
                     <td className="py-3 px-4 text-xs">{n.years_of_experience || 0} years</td>
                     <td className="py-3 px-4 text-sm">{n.contact_number || "—"}</td>
                     <td className="py-3 px-4">
                       <button
                         onClick={() => deleteNurse(n.id)}
                         className="px-2 py-1 bg-destructive text-destructive-foreground rounded text-xs font-medium hover:opacity-90 transition flex items-center gap-1"
                       >
                         <Trash2 className="w-3 h-3" />
                         Delete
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
