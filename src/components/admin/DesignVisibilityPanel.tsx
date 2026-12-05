import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export default function DesignVisibilityPanel() {
  const { user, roles } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = roles.includes("admin");
  const { data: designs = [], isLoading, error, refetch } = useQuery({
    queryKey: ["admin-design-visibility", user?.id],
    enabled: !!user && isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("designs")
        .select("id, title, description, image_url, is_public, created_at")
        .eq("is_public", true)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const unpublish = async (id: string) => {
    if (!user || !isAdmin) {
      toast.error("Admin access required");
      return;
    }
    const { data, error } = await supabase.rpc("admin_set_design_visibility", {
      p_design_id: id,
      p_is_public: false,
      p_reason: "Unpublished by an administrator",
    });
    if (error || data !== true) {
      toast.error(error?.message || "Could not unpublish design");
      return;
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-design-visibility"] }),
      queryClient.invalidateQueries({ queryKey: ["designs"] }),
    ]);
    toast.success("Design unpublished");
  };

  return (
    <section>
      <h2 className="font-heading text-2xl font-bold text-foreground mb-2">Discovery Designs</h2>
      <p className="text-muted-foreground text-sm mb-6">Public designs can be unpublished after a moderation review. Unpublishing is recorded in the admin audit log.</p>
      {isLoading && <p className="text-muted-foreground" role="status">Loading designs…</p>}
      {error && <Button variant="outline" onClick={() => refetch()}>Retry loading designs</Button>}
      {!isLoading && !error && designs.length === 0 && <p className="text-muted-foreground">No public designs to review.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {designs.map(design => (
          <article key={design.id} className="border border-border rounded-lg overflow-hidden bg-card">
            <img src={design.image_url} alt={design.title} width={400} height={400} loading="lazy" decoding="async" className="w-full aspect-square object-contain bg-secondary" />
            <div className="p-4 space-y-3">
              <p className="text-sm font-medium text-foreground line-clamp-1">{design.title}</p>
              {design.description && <p className="text-sm text-muted-foreground line-clamp-2">{design.description}</p>}
              <p className="text-xs text-emerald-400">Public</p>
              <Button variant="outline" size="sm" className="w-full border-destructive/50 text-destructive" onClick={() => unpublish(design.id)}>
                Unpublish design
              </Button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
