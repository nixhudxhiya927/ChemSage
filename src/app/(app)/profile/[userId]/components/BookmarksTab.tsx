import { useEffect, useState } from "react";
import { createClientComponentClient } from "@/lib/supabase";
import { 
  FileText, Database, Users, Bookmark, BookmarkMinus 
} from "lucide-react";
import { EmptyState, LoadingCard } from "@/components/ui/Feedback";
import type { Profile } from "@/lib/types";

export default function BookmarksTab({ profile }: { profile: Profile }) {
  const supabase = createClientComponentClient();
  const [bookmarks, setBookmarks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchBookmarks = async () => {
      // Fetch stars and join with related tables
      const { data, error } = await supabase
        .from("stars")
        .select(`
          id, 
          created_at,
          resource_id, paper_id, room_id,
          resources (id, title, category),
          exam_papers (id, subject, exam_type),
          rooms (id, name, description)
        `)
        .eq("user_id", profile.id)
        .order("created_at", { ascending: false });

      if (!error && data) {
        setBookmarks(data);
      }
      setLoading(false);
    };

    void fetchBookmarks();
  }, [profile.id]);

  const handleUnsave = async (starId: string) => {
    const { error } = await supabase.from("stars").delete().eq("id", starId);
    if (!error) {
      setBookmarks(prev => prev.filter(b => b.id !== starId));
    }
  };

  if (loading) return <LoadingCard />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-lg font-bold text-[var(--fg-default)]">Saved Content</h2>
      </div>

      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-raised)] overflow-hidden">
        {bookmarks.length === 0 ? (
          <div className="p-8">
            <EmptyState 
              title="No saved content" 
              description="Bookmarks help you keep track of useful resources, past papers, and study circles." 
              action={<a href="/vault" className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors">Explore the Vault</a>}
            />
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-default)]">
            {bookmarks.map((b) => {
              let title = "Unknown";
              let meta = "Unknown";
              let type = "unknown";
              let Icon = Bookmark;
              let color = "text-[var(--fg-muted)]";
              let bg = "bg-[var(--tint-2)]";

              if (b.resources) {
                title = b.resources.title;
                meta = b.resources.category;
                type = "Resource";
                Icon = Database;
                color = "text-[var(--accent)]";
                bg = "bg-[var(--accent)]/10";
              } else if (b.exam_papers) {
                title = b.exam_papers.subject;
                meta = b.exam_papers.exam_type;
                type = "Past Paper";
                Icon = FileText;
                color = "text-[var(--info)]";
                bg = "bg-[var(--info-muted)]";
              } else if (b.rooms) {
                title = b.rooms.name;
                meta = "Study Circle";
                type = "Group";
                Icon = Users;
                color = "text-[var(--mod-hub)]";
                bg = "bg-[var(--mod-hub)]/10";
              }

              return (
                <div key={b.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors hover:bg-[var(--bg-subtle)]">
                  <div className="flex gap-4 items-center">
                    <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border-default)] ${bg} ${color}`}>
                      <Icon size={20} />
                    </div>
                    <div>
                      <p className="text-base font-bold text-[var(--fg-default)]">{title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs font-medium text-[var(--fg-muted)]">
                        <span className="rounded bg-[var(--bg-base)] px-1.5 py-0.5 border border-[var(--border-default)] uppercase tracking-wider text-[11px]">
                          {type}
                        </span>
                        <span>•</span>
                        <span>{meta}</span>
                      </div>
                    </div>
                  </div>

                  <button 
                    onClick={() => handleUnsave(b.id)}
                    className="group flex items-center gap-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-default)] px-4 py-2 text-xs font-bold text-[var(--fg-muted)] transition-all hover:text-[var(--warning)] hover:border-[var(--warning-border)]"
                  >
                    <BookmarkMinus size={14} className="group-hover:fill-[var(--warning)]/20" /> Unsave
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
