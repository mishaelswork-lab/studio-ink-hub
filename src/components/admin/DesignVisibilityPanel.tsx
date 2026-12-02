import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

export default function DesignVisibilityPanel() {
  const { user, roles } = useAuth();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState<string | null>(null);
  const { data: designs = [], isLoading, error, refetch } = useQuery({
    queryKey: ["admin-design-visibility", user?.id],
    enabled: !!user && roles.includes("admin"),
    queryFn: async () => {
      const { data, error } = await supabase.from("daily_designs").select("id, description, image_url, thumb_url, published, active")
        .order("published", { ascending: true }).order("fetched_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const changeVisibility = async (id: string, field: "published" | "active", value: boolean) => {
    if (!user || !roles.includes("admin") || saving) return;
    setSaving(id);
    try {
      const changes = field === "published" ? { published: value } : { active: value };
      const { data, error } = await supabase.from("daily_designs").update(changes).eq("id", id).select("id").single();
      if (error || !data) throw error || new Error("Design not updated");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-design-visibility"] }),
        queryClient.invalidateQueries({ queryKey: ["daily_designs"] }),
      ]);
      toast.success("Design visibility saved");
    } catch {
      toast.error("Could not save design visibility");
    } finally {
      setSaving(null);
    }
  };

  return <section>
    <h2 className="font-heading text-2xl font-bold text-foreground mb-6">Discovery Designs</h2>
    {isLoading && <p className="text-muted-foreground" role="status">Loading designs…</p>}
    {error && <Button variant="outline" onClick={() => refetch()}>Retry loading designs</Button>}
    {!isLoading && !error && designs.length === 0 && <p className="text-muted-foreground">No designs yet.</p>}
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
      {designs.map(design => <article key={design.id} className="border border-border rounded-lg overflow-hidden bg-card">
        <img src={design.thumb_url || design.image_url} alt={design.description || "Tattoo design"} width={400} height={400} loading="lazy" decoding="async" className="w-full aspect-square object-contain bg-secondary" />
        <div className="p-4 space-y-3">
          <p className="text-sm text-foreground line-clamp-2">{design.description || "Tattoo design"}</p>
          <p className="text-xs text-muted-foreground">{design.published && design.active ? "Public" : "Private"}</p>
          <label className="flex justify-between items-center gap-3 text-sm text-foreground">Published
            <Switch aria-label={`Published ${design.id}`} checked={design.published} disabled={saving !== null} onCheckedChange={value => changeVisibility(design.id, "published", value)} />
          </label>
          <label className="flex justify-between items-center gap-3 text-sm text-foreground">Active
            <Switch aria-label={`Active ${design.id}`} checked={design.active} disabled={saving !== null} onCheckedChange={value => changeVisibility(design.id, "active", value)} />
          </label>
        </div>
      </article>)}
    </div>
  </section>;
}