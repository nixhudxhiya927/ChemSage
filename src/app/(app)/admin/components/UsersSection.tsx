import { useMemo, useState } from "react";
import { Search, Shield, MoreVertical, Ban, UserCheck, UserMinus } from "lucide-react";
import { EmptyState } from "@/components/ui/Feedback";
import { createClientComponentClient } from "@/lib/supabase";
import type { Profile } from "@/lib/types";

interface UsersProps {
  profiles: Profile[];
  setProfiles: React.Dispatch<React.SetStateAction<Profile[]>>;
  logAdminAction: (action: string, targetType: string, targetId?: string, details?: any) => Promise<void>;
  profile: Profile;
}

export default function UsersSection({ profiles, setProfiles, logAdminAction, profile: currentAdmin }: UsersProps) {
  const supabase = createClientComponentClient();
  const [search, setSearch] = useState("");
  const [filterProgramme, setFilterProgramme] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  const filteredUsers = useMemo(() => {
    return profiles.filter((p) => {
      if (p.status === "pending") return false; // Handled in Pending Section
      const matchProgramme = filterProgramme === "All" || p.programme === filterProgramme;
      const matchStatus = filterStatus === "All" || p.status === filterStatus;
      const matchSearch = p.name.toLowerCase().includes(search.toLowerCase()) || (p.roll_no || "").toLowerCase().includes(search.toLowerCase());
      return matchProgramme && matchStatus && matchSearch;
    });
  }, [profiles, filterProgramme, filterStatus, search]);

  const toggleStatus = async (user: Profile) => {
    const newStatus = user.status === "banned" ? "active" : "banned";
    const { error } = await supabase.rpc("admin_update_user_status", { target_user_id: user.id, new_status: newStatus });
    if (!error) {
      setProfiles((cur) => cur.map((p) => p.id === user.id ? { ...p, status: newStatus } : p));
      await logAdminAction(
        newStatus === "banned" ? "Ban User" : "Unban User",
        "Profile",
        user.id,
        { target_name: user.name, target_roll_no: user.roll_no }
      );
    } else {
      console.error("Failed to update status:", error);
      alert("Failed to update status: " + error.message);
    }
    setActiveMenuId(null);
  };

  const toggleAdmin = async (user: Profile) => {
    const newRole = user.role === "admin" ? "student" : "admin";
    const { error } = await supabase.rpc("admin_update_user_role", { target_user_id: user.id, new_role: newRole });
    if (!error) {
      setProfiles((cur) => cur.map((p) => p.id === user.id ? { ...p, role: newRole } : p));
      await logAdminAction(
        newRole === "admin" ? "Make Admin" : "Revoke Admin",
        "Profile",
        user.id,
        { target_name: user.name, target_roll_no: user.roll_no }
      );
    } else {
      console.error("Failed to update role:", error);
      alert("Failed to update role: " + error.message);
    }
    setActiveMenuId(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[var(--fg-default)] mb-1">User Directory</h2>
        <p className="text-sm text-[var(--fg-muted)]">Manage verified students and administrators.</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--fg-muted)]" />
          <input 
            value={search} 
            onChange={(e) => setSearch(e.target.value)} 
            placeholder="Search by name or roll number..." 
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-base)] py-2.5 pl-11 pr-4 text-sm font-medium text-[var(--fg-default)] outline-none transition-colors focus:border-[var(--accent)]" 
          />
        </div>
        <select 
          value={filterProgramme} 
          onChange={(e) => setFilterProgramme(e.target.value)} 
          className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-base)] px-4 py-2.5 text-sm font-medium text-[var(--fg-default)] outline-none transition-colors focus:border-[var(--accent)]"
        >
          <option value="All">All Programmes</option>
          <option value="BS">BS</option>
          <option value="MSc">MSc</option>
          <option value="PhD">PhD</option>
        </select>
        <select 
          value={filterStatus} 
          onChange={(e) => setFilterStatus(e.target.value)} 
          className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-base)] px-4 py-2.5 text-sm font-medium text-[var(--fg-default)] outline-none transition-colors focus:border-[var(--accent)]"
        >
          <option value="All">All Statuses</option>
          <option value="active">Active</option>
          <option value="banned">Banned</option>
        </select>
      </div>

      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] overflow-visible">
        {filteredUsers.length === 0 ? (
          <div className="p-8"><EmptyState title="No users found" description="Try adjusting your search filters." /></div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--bg-subtle)]">
              <tr className="border-b border-[var(--border-default)] text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                <th className="px-5 py-4">User</th>
                <th className="px-5 py-4">Programme</th>
                <th className="px-5 py-4">Role</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {filteredUsers.map((user) => (
                <tr key={user.id} className="transition-colors hover:bg-[var(--bg-subtle)]/50">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-base)] border border-[var(--border-default)] text-xs font-bold text-[var(--accent)]">
                        {user.name?.[0]?.toUpperCase() || "?"}
                      </div>
                      <div>
                        <p className="font-bold text-[var(--fg-default)]">{user.name}</p>
                        <p className="text-xs text-[var(--fg-muted)]">{user.roll_no}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <span className="font-medium text-[var(--fg-muted)]">{user.programme} '{user.batch_year.toString().slice(2)}</span>
                  </td>
                  <td className="px-5 py-4">
                    {user.role === "admin" ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--warning-muted)] px-2 py-1 text-[11px] font-bold uppercase text-[var(--warning)]">
                        <Shield size={12} /> Admin
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--tint-2)] px-2 py-1 text-[11px] font-bold uppercase text-[var(--fg-muted)]">
                        Student
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    <span className={`inline-flex rounded-md px-2 py-1 text-[11px] font-bold uppercase ${
                      user.status === "active" ? "bg-[var(--success-muted)] text-[var(--success)]" : "bg-[var(--error-muted)] text-[var(--error)]"
                    }`}>
                      {user.status}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-right relative">
                    <button 
                      onClick={() => setActiveMenuId(activeMenuId === user.id ? null : user.id)}
                      className="p-1.5 text-[var(--fg-muted)] hover:text-[var(--fg-default)] hover:bg-[var(--tint-2)] rounded-md transition-colors"
                    >
                      <MoreVertical size={16} />
                    </button>

                    {activeMenuId === user.id && (
                      <div className="absolute right-6 top-10 z-10 w-48 rounded-lg border border-[var(--border-default)] bg-[var(--bg-inset)] p-1 shadow-xl">
                        <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">Actions</div>
                        
                        {user.id !== currentAdmin.id && (
                          <>
                            <button 
                              onClick={() => toggleAdmin(user)}
                              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-left text-[var(--fg-default)] hover:bg-[var(--tint-2)]"
                            >
                              {user.role === "admin" ? <UserMinus size={14} /> : <Shield size={14} />}
                              {user.role === "admin" ? "Revoke Admin" : "Make Admin"}
                            </button>
                            
                            <button 
                              onClick={() => toggleStatus(user)}
                              className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-left ${
                                user.status === "banned" ? "text-[var(--success)] hover:bg-[var(--success-muted)]" : "text-[var(--error)] hover:bg-[var(--error-muted)]"
                              }`}
                            >
                              {user.status === "banned" ? <UserCheck size={14} /> : <Ban size={14} />}
                              {user.status === "banned" ? "Unban User" : "Ban User"}
                            </button>
                          </>
                        )}
                        
                        {user.id === currentAdmin.id && (
                          <div className="px-3 py-2 text-xs text-[var(--fg-muted)]">Cannot modify your own account here.</div>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      
      {/* Click outside to close menu handler could be added here, but relying on re-clicking or selecting for now */}
    </div>
  );
}
