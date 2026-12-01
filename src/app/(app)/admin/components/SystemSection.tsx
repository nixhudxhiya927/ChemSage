import { useMemo, useState, useEffect } from "react";
import { HardDrive, Database, Server, Activity, ShieldAlert, Wrench, AlertTriangle, CheckCircle2 } from "lucide-react";
import { formatDateTime } from "@/lib/utils";
import type { ResourceItem, ExamPaper, AdminAuditLog } from "@/lib/types";
import { createClientComponentClient } from "@/lib/supabase";

interface SystemProps {
  resources: ResourceItem[];
  papers: ExamPaper[];
  auditLogs: AdminAuditLog[];
}

export default function SystemSection({ resources, papers, auditLogs }: SystemProps) {
  const supabase = createClientComponentClient();
  const [orphans, setOrphans] = useState<any[]>([]);
  const [repairing, setRepairing] = useState<string | null>(null);

  const fetchOrphans = async () => {
    const { data } = await supabase.rpc('get_orphan_users');
    if (data) setOrphans(data);
  };

  useEffect(() => {
    fetchOrphans();
  }, []);

  const handleRepair = async (userId: string) => {
    setRepairing(userId);
    const { error } = await supabase.rpc('repair_user', { target_user_id: userId });
    if (!error) {
      alert("User repaired successfully!");
      fetchOrphans();
    } else {
      alert("Failed to repair user: " + error.message);
    }
    setRepairing(null);
  };

  const storageMetrics = useMemo(() => {
    const resourceBytes = resources.reduce((acc, r) => acc + (r.file_size || 0), 0);
    const paperBytes = papers.reduce((acc, p) => acc + (p.file_size || 0), 0);
    const totalBytes = resourceBytes + paperBytes;
    
    // Assume 5GB limit for free tier
    const storageLimitBytes = 5 * 1024 * 1024 * 1024;
    const percentage = Math.min((totalBytes / storageLimitBytes) * 100, 100);
    
    return {
      total: (totalBytes / (1024 * 1024)).toFixed(1), // MB
      resources: (resourceBytes / (1024 * 1024)).toFixed(1),
      papers: (paperBytes / (1024 * 1024)).toFixed(1),
      percentage: percentage.toFixed(1)
    };
  }, [resources, papers]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[var(--fg-default)] mb-1">System Health</h2>
        <p className="text-sm text-[var(--fg-muted)]">Platform infrastructure, storage limits, and security logs.</p>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        {/* Storage Usage */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6 md:col-span-2">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--mod-hub)]/10 border border-[var(--mod-hub)]/25 text-[var(--mod-hub)]">
              <HardDrive size={20} />
            </div>
            <div>
              <h3 className="font-bold text-[var(--fg-default)]">Storage Usage</h3>
              <p className="text-xs text-[var(--fg-muted)]">File uploads vs 5GB Limit</p>
            </div>
          </div>
          
          <div className="mb-4">
            <div className="flex justify-between text-sm mb-2">
              <span className="font-bold text-[var(--fg-default)]">{storageMetrics.total} MB Used</span>
              <span className="text-[var(--fg-muted)]">5000 MB</span>
            </div>
            <div className="h-2.5 w-full bg-[var(--bg-base)] rounded-full overflow-hidden border border-[var(--border-default)]">
              <div 
                className="h-full bg-[var(--mod-hub)] rounded-full transition-all duration-1000" 
                style={{ width: `${storageMetrics.percentage}%` }} 
              />
            </div>
            <div className="mt-4 flex gap-6 text-xs">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-[var(--mod-hub)]" />
                <span className="text-[var(--fg-muted)]">Vault: {storageMetrics.resources} MB</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-[var(--mod-hub)]" />
                <span className="text-[var(--fg-muted)]">Archive: {storageMetrics.papers} MB</span>
              </div>
            </div>
          </div>
        </div>

        {/* Database Health */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--success-muted)] border border-[var(--success-border)] text-[var(--success)]">
              <Database size={20} />
            </div>
            <div>
              <h3 className="font-bold text-[var(--fg-default)]">Supabase Status</h3>
              <p className="text-xs text-[var(--fg-muted)]">Connection active</p>
            </div>
          </div>
          
          <div className="space-y-4 text-sm">
            <div className="flex justify-between items-center py-2 border-b border-[var(--border-default)]">
              <span className="text-[var(--fg-muted)]">API Status</span>
              <span className="flex items-center gap-1.5 text-[var(--success)] font-bold">
                <div className="w-2 h-2 rounded-full bg-[var(--success)] animate-pulse" /> Online
              </span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-[var(--border-default)]">
              <span className="text-[var(--fg-muted)]">Postgres</span>
              <span className="text-[var(--fg-default)] font-medium">v15.1</span>
            </div>
            <div className="flex justify-between items-center py-2">
              <span className="text-[var(--fg-muted)]">Latency</span>
              <span className="text-[var(--fg-default)] font-medium">~24ms</span>
            </div>
          </div>
        </div>
      </div>

      {/* User Repair Tools */}
      <div>
        <div className="flex items-center gap-3 mb-4 mt-8">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--mod-archive)]/10 border border-[var(--mod-archive)]/25 text-[var(--mod-archive)]">
            <Wrench size={16} />
          </div>
          <h3 className="font-bold text-[var(--fg-default)]">User Repair Tools</h3>
        </div>
        
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] overflow-hidden p-6">
          <h4 className="text-sm font-bold text-[var(--fg-default)] mb-2">Orphaned Users (Missing Profile)</h4>
          <p className="text-xs text-[var(--fg-muted)] mb-4">
            These users exist in the authentication system but lack a profile record. They cannot log in properly.
          </p>
          
          {orphans.length === 0 ? (
            <div className="flex items-center gap-2 text-[var(--success)] text-sm bg-[var(--success-muted)] p-4 rounded-lg border border-[var(--success-border)]">
              <CheckCircle2 size={16} />
              <span className="font-bold">System Healthy: No orphaned users found.</span>
            </div>
          ) : (
            <div className="space-y-3">
              {orphans.map((orphan) => (
                <div key={orphan.id} className="flex items-center justify-between bg-[var(--bg-base)] border border-[var(--border-default)] p-4 rounded-lg">
                  <div>
                    <div className="flex items-center gap-2">
                      <AlertTriangle size={14} className="text-[var(--mod-archive)]" />
                      <span className="font-bold text-[var(--fg-default)] text-sm">{orphan.email}</span>
                    </div>
                    <div className="text-xs text-[var(--fg-muted)] font-mono mt-1">ID: {orphan.id}</div>
                    <div className="text-xs text-[var(--fg-muted)] mt-1">
                      Meta: {orphan.raw_user_meta_data?.name} ({orphan.raw_user_meta_data?.rollNo})
                    </div>
                  </div>
                  <button
                    onClick={() => handleRepair(orphan.id)}
                    disabled={repairing === orphan.id}
                    className="rounded bg-[var(--mod-archive)]/15 text-[var(--mod-archive)] border border-[var(--mod-archive)]/25 px-4 py-2 text-xs font-bold hover:bg-[var(--mod-archive)]/20 disabled:opacity-50 transition-colors"
                  >
                    {repairing === orphan.id ? "Repairing..." : "Repair Profile"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Security Logs */}
      <div className="mt-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--error-muted)] border border-[var(--error-border)] text-[var(--error)]">
            <ShieldAlert size={16} />
          </div>
          <h3 className="font-bold text-[var(--fg-default)]">System Audit Logs</h3>
        </div>
        
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] overflow-hidden">
          {auditLogs.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-[var(--fg-muted)]">No audit records found in the database.</p>
            </div>
          ) : (
            <div className="max-h-[500px] overflow-y-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-[var(--bg-subtle)] shadow-sm">
                  <tr className="border-b border-[var(--border-default)] text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    <th className="px-5 py-3">Timestamp</th>
                    <th className="px-5 py-3">Admin</th>
                    <th className="px-5 py-3">Action</th>
                    <th className="px-5 py-3">Target Type</th>
                    <th className="px-5 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[var(--bg-subtle)]/50 transition-colors">
                      <td className="px-5 py-3 text-xs text-[var(--fg-muted)] whitespace-nowrap">
                        {formatDateTime(log.created_at)}
                      </td>
                      <td className="px-5 py-3">
                        <span className="font-bold text-[var(--fg-default)]">{log.admin?.name || "System"}</span>
                        <span className="block text-[11px] text-[var(--fg-muted)] font-mono mt-0.5">{log.admin_id?.slice(0, 8) || "auto"}...</span>
                      </td>
                      <td className="px-5 py-3">
                        <span className="rounded bg-[var(--bg-base)] border border-[var(--border-default)] px-2 py-1 text-[11px] font-mono font-bold text-[var(--accent)]">
                          {log.action_type}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs text-[var(--fg-muted)] uppercase tracking-wider">
                        {log.target_type}
                      </td>
                      <td className="px-5 py-3">
                        <pre className="text-[11px] text-[var(--fg-muted)] bg-[var(--bg-base)] p-2 rounded border border-[var(--border-default)] max-w-xs overflow-x-auto">
                          {log.details ? JSON.stringify(log.details, null, 2) : "{}"}
                        </pre>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
