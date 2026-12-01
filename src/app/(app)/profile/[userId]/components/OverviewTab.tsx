import { useEffect, useState } from "react";
import { User, Activity, TrendingUp, CheckCircle2, ShieldAlert, Star, Folder, Download, Bookmark, Users } from "lucide-react";
import { createClientComponentClient } from "@/lib/supabase";
import type { Profile } from "@/lib/types";

export default function OverviewTab({ profile, isOwner }: { profile: Profile; isOwner: boolean }) {
  const supabase = createClientComponentClient();
  const [analytics, setAnalytics] = useState<any>(null);

  useEffect(() => {
    const fetchAnalytics = async () => {
      const { data } = await supabase.rpc("get_profile_analytics", { p_user_id: profile.id });
      if (data) setAnalytics(data);
    };
    void fetchAnalytics();
  }, [profile.id]);

  const calculateCompletion = () => {
    let score = 0;
    if (profile.avatar_url) score += 15;
    if (profile.banner_url) score += 10;
    if (profile.bio) score += 15;
    if (profile.academic_interests && profile.academic_interests.length > 0) score += 20;
    if (profile.preferred_subjects && profile.preferred_subjects.length > 0) score += 20;
    // Profile Metadata Complete (Name, Programme, etc.)
    if (profile.name && profile.programme && profile.batch_year) score += 10;
    // Activity Present (we can assume based on analytics)
    if (analytics && analytics.activity_count > 0) score += 10;
    
    return Math.min(score, 100);
  };
  
  const completion = calculateCompletion();
  const initials = profile.name.substring(0, 2).toUpperCase();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[var(--fg-default)] mb-1">Account Overview</h2>
        <p className="text-sm text-[var(--fg-muted)]">At-a-glance summary of your identity and community presence.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        
        {/* Profile Completion Card (Owner Only) */}
        {isOwner && (
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)]">
                <CheckCircle2 size={18} />
              </div>
              <h3 className="text-sm font-bold text-[var(--fg-default)] uppercase tracking-wider">Profile Setup</h3>
            </div>
            <div className="flex justify-between items-end mb-2">
              <span className="text-3xl font-black text-[var(--fg-default)]">{completion}%</span>
              <span className="text-xs font-bold text-[var(--fg-muted)]">{completion === 100 ? "Complete" : "Incomplete"}</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${completion}%` }} />
            </div>
          </div>
        )}

        {/* Reputation Score Card */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-lg bg-[var(--warning-muted)] text-[var(--warning)]">
              <Star size={18} />
            </div>
            <h3 className="text-sm font-bold text-[var(--fg-default)] uppercase tracking-wider">Reputation Score</h3>
          </div>
          <div className="flex items-end gap-2">
            <span className="text-4xl font-black text-[var(--fg-default)]">{profile.reputation_score || 0}</span>
            <span className="text-xs font-bold text-[var(--fg-muted)] mb-1 pb-0.5">PTS</span>
          </div>
        </div>

        {/* Account Status Card */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-lg bg-[var(--success-muted)] text-[var(--success)]">
              <ShieldAlert size={18} />
            </div>
            <h3 className="text-sm font-bold text-[var(--fg-default)] uppercase tracking-wider">Account Status</h3>
          </div>
          <div className="mt-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
              profile.status === "active" ? "bg-[var(--success-muted)] text-[var(--success)]" :
              profile.status === "pending" ? "bg-[var(--warning-muted)] text-[var(--warning)]" :
              "bg-[var(--error-muted)] text-[var(--error)]"
            }`}>
              {profile.status}
            </span>
          </div>
        </div>

      </div>

      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] overflow-hidden">
        {/* Banner */}
        <div 
          className={`h-32 w-full relative overflow-hidden bg-cover bg-center ${profile.banner_url ? "" : "paper-grid bg-[var(--bg-subtle)]"}`}
          style={profile.banner_url ? { backgroundImage: `url(${profile.banner_url})` } : {}}
        />
        <div className="px-6 pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div className="relative -mt-10 flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border-4 border-[var(--bg-raised)] bg-[var(--bg-base)] shadow-[var(--elev-md)]">
              {profile.avatar_url ? (
                <img src={profile.avatar_url} alt={profile.name} className="h-full w-full object-cover" />
              ) : (
                <span className="text-2xl font-extrabold text-[var(--accent)]">{initials}</span>
              )}
            </div>
            <div className="mb-1">
              <h1 className="text-xl font-bold text-[var(--fg-default)]">{profile.name}</h1>
              <p className="text-xs font-mono text-[var(--fg-muted)] mt-1">{profile.roll_no} • {profile.programme} '{profile.batch_year?.toString().slice(2) || "XX"}</p>
            </div>
          </div>
          <div className="mt-4 text-sm text-[var(--fg-default)]">
            {profile.bio || "No biography provided."}
          </div>
        </div>
      </div>

      {analytics && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-4 flex flex-col items-center justify-center text-center">
            <Folder size={18} className="text-[var(--info)] mb-2" />
            <span className="text-2xl font-black text-[var(--fg-default)]">{analytics.resources_uploaded}</span>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] mt-1">Uploads</span>
          </div>
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-4 flex flex-col items-center justify-center text-center">
            <Download size={18} className="text-[var(--success)] mb-2" />
            <span className="text-2xl font-black text-[var(--fg-default)]">{analytics.total_downloads}</span>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] mt-1">Downloads Generated</span>
          </div>
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-4 flex flex-col items-center justify-center text-center">
            <Bookmark size={18} className="text-[var(--warning)] mb-2" />
            <span className="text-2xl font-black text-[var(--fg-default)]">{analytics.bookmarks}</span>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] mt-1">Bookmarks</span>
          </div>
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] p-4 flex flex-col items-center justify-center text-center">
            <Users size={18} className="text-[var(--mod-hub)] mb-2" />
            <span className="text-2xl font-black text-[var(--fg-default)]">{analytics.circles_joined}</span>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] mt-1">Study Circles</span>
          </div>
        </div>
      )}

    </div>
  );
}
