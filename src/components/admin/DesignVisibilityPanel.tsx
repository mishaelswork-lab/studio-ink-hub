import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

type DesignRow = {
  id: string;
  title: string;
  description: string | null;
  style: string | null;
  placement: string | null;
  image_url: string;
  is_public: boolean;
  created_at: string | null;
};

export default function DesignVisibilityPanel() {
  const { user, roles } = useAuth();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState<string | null>(null);
  const { data: designs = [], isLoading, error, refetch } = useQuery({
    queryKey: ["admin-design-visibility", user?.id],
    enabled: !!user && roles.includes("admin"),
    queryFn: async (): Promise<DesignRow[]> => {
      const { data, error } = await supabase.rpc("admin_list_designs");
      if (error) throw error;
      return (data || []) as DesignRow[];
    },
  });

  const changeVisibility = async (id: string, value: boolean) => {
    if (!user || !roles.includes("admin") || saving) return;
    setSaving(id);
    try {
      const { data, error } = await supabase.rpc("admin_set_design_visibility", {
        p_design_id: id,
        p_is_public: value,
        p_reason: null,
      });
      if (error || data !== true) throw error || new Error("Design visibility was not updated");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-design-visibility"] }),
        queryClient.invalidateQueries({ queryKey: ["designs"] }),
      ]);
      toast.success(value ? "Design published" : "Design hidden");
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
        <img src={design.image_url} alt={design.description || design.title || "Tattoo design"} width={400} height={400} loading="lazy" decoding="async" className="w-full aspect-square object-contain bg-secondary" />
        <div className="p-4 space-y-3">
          <p className="text-sm text-foreground line-clamp-2">{design.description || design.title || "Tattoo design"}</p>
          <p className="text-xs text-muted-foreground">{design.is_public ? "Public" : "Private"}</p>
          <label className="flex justify-between items-center gap-3 text-sm text-foreground">
            Publicly visible
            <Switch aria-label={`Public visibility ${design.id}`} checked={design.is_public} disabled={saving !== null} onCheckedChange={value => changeVisibility(design.id, value)} />
          </label>
        </div>
      </article>)}
    </div>
  </section>;
}
