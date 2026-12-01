import { useMemo } from "react";
import { Trophy, Download, MessageSquare, Activity, User, FileBox } from "lucide-react";
import type { Profile, ResourceItem, ExamPaper, Room } from "@/lib/types";

interface AnalyticsProps {
  profiles: Profile[];
  resources: ResourceItem[];
  papers: ExamPaper[];
  rooms: Room[];
}

export default function AnalyticsSection({ profiles, resources, papers, rooms }: AnalyticsProps) {
  
  // Calculate top contributors
  const topContributors = useMemo(() => {
    const counts: Record<string, number> = {};
    resources.forEach(r => { counts[r.uploaded_by] = (counts[r.uploaded_by] || 0) + 1; });
    papers.forEach(p => { counts[p.uploaded_by] = (counts[p.uploaded_by] || 0) + 1; });
    
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([userId, count]) => {
        const profile = profiles.find(p => p.id === userId);
        return { user: profile, count };
      })
      .filter(item => item.user);
  }, [profiles, resources, papers]);

  // Calculate most downloaded files
  const topDownloads = useMemo(() => {
    const r = resources.map(res => ({ id: res.id, title: res.title, type: "Resource", downloads: res.download_count || 0 }));
    const p = papers.map(pap => ({ id: pap.id, title: pap.subject, type: "Exam Paper", downloads: pap.download_count || 0 }));
    
    return [...r, ...p]
      .sort((a, b) => b.downloads - a.downloads)
      .slice(0, 5);
  }, [resources, papers]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[var(--fg-default)] mb-1">Platform Analytics</h2>
        <p className="text-sm text-[var(--fg-muted)]">Insights into user engagement and resource utilization.</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        
        {/* Top Contributors */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--warning-muted)] border border-[var(--warning-border)] text-[var(--warning)]">
              <Trophy size={20} />
            </div>
            <div>
              <h3 className="font-bold text-[var(--fg-default)]">Top Contributors</h3>
              <p className="text-xs text-[var(--fg-muted)]">Users with the most uploads</p>
            </div>
          </div>
          
          <div className="space-y-4">
            {topContributors.length === 0 ? (
              <p className="text-sm text-[var(--fg-muted)]">No data available.</p>
            ) : (
              topContributors.map((item, index) => (
                <div key={item.user!.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-base)] border border-[var(--border-default)] text-xs font-bold text-[var(--fg-default)]">
                      {index + 1}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[var(--fg-default)]">{item.user!.name}</p>
                      <p className="text-xs text-[var(--fg-muted)]">{item.user!.programme} '{item.user!.batch_year.toString().slice(2)}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-[var(--accent)]">{item.count}</p>
                    <p className="text-[11px] uppercase tracking-wider text-[var(--fg-muted)]">Uploads</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Most Downloaded */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--info-muted)] border border-[var(--info-border)] text-[var(--info)]">
              <Download size={20} />
            </div>
            <div>
              <h3 className="font-bold text-[var(--fg-default)]">Most Downloaded</h3>
              <p className="text-xs text-[var(--fg-muted)]">Highest engagement files</p>
            </div>
          </div>
          
          <div className="space-y-4">
            {topDownloads.length === 0 || topDownloads.every(d => d.downloads === 0) ? (
              <p className="text-sm text-[var(--fg-muted)]">No download data available.</p>
            ) : (
              topDownloads.map((item, index) => (
                <div key={item.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-3 max-w-[70%]">
                    <FileBox size={16} className="text-[var(--fg-muted)] shrink-0" />
                    <div className="truncate">
                      <p className="text-sm font-bold text-[var(--fg-default)] truncate">{item.title}</p>
                      <p className="text-xs text-[var(--fg-muted)]">{item.type}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-[var(--fg-default)]">{item.downloads}</p>
                    <p className="text-[11px] uppercase tracking-wider text-[var(--fg-muted)]">Downloads</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Study Circles */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--mod-hub)]/10 border border-[var(--mod-hub)]/25 text-[var(--mod-hub)]">
              <MessageSquare size={20} />
            </div>
            <div>
              <h3 className="font-bold text-[var(--fg-default)]">Study Circles</h3>
              <p className="text-xs text-[var(--fg-muted)]">Active collaborative rooms</p>
            </div>
          </div>
          
          <div className="space-y-4">
            {rooms.length === 0 ? (
              <p className="text-sm text-[var(--fg-muted)]">No study circles created.</p>
            ) : (
              rooms.slice(0, 5).map((room) => (
                <div key={room.id} className="flex flex-col border-b border-[var(--border-default)] pb-3 last:border-0 last:pb-0">
                  <p className="text-sm font-bold text-[var(--fg-default)]">{room.name}</p>
                  <p className="text-xs text-[var(--fg-muted)] truncate mt-0.5">{room.description || "No description"}</p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* System Activity (Mocked graph area) */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6 flex flex-col">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--success-muted)] border border-[var(--success-border)] text-[var(--success)]">
              <Activity size={20} />
            </div>
            <div>
              <h3 className="font-bold text-[var(--fg-default)]">Weekly Activity</h3>
              <p className="text-xs text-[var(--fg-muted)]">Uploads and logins past 7 days</p>
            </div>
          </div>
          
          <div className="flex-1 min-h-[150px] flex items-center justify-center border border-dashed border-[var(--border-default)] rounded-lg bg-[var(--bg-base)]">
            <p className="text-xs text-[var(--fg-muted)]">Chart integration pending</p>
          </div>
        </div>
        
      </div>
    </div>
  );
}
