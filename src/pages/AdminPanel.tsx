import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import { Users, CalendarDays, BarChart3, Settings, LogOut, TrendingUp, IndianRupee, Film, Trash2, Shield, ShieldCheck, Check, X, ScrollText, Sparkles, Activity, Zap, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Database, Json } from "@/integrations/supabase/types";
import { Textarea } from "@/components/ui/textarea";
const AddArtistDialog = lazy(() => import("@/components/admin/AddArtistDialog"));
const PerfMetricsPanel = lazy(() => import("@/components/admin/PerfMetricsPanel"));
const UsageHotspotsPanel = lazy(() => import("@/components/admin/UsageHotspotsPanel"));
const PlatformSettingsPanel = lazy(() => import("@/components/admin/PlatformSettingsPanel"));
const DesignVisibilityPanel = lazy(() => import("@/components/admin/DesignVisibilityPanel"));

const adminTabs = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "artists", label: "Artists", icon: Users },
  { id: "applications", label: "Applications", icon: ShieldCheck },
  { id: "portfolio", label: "Portfolio", icon: Images },
  { id: "bookings", label: "Bookings", icon: CalendarDays },
  { id: "reels", label: "Reels", icon: Film },
  { id: "moderation", label: "Moderation", icon: Shield },
  { id: "designs", label: "Discovery Designs", icon: Sparkles },
  { id: "ugc", label: "Content Reports", icon: Shield },
  { id: "featured", label: "Featured", icon: Sparkles },
  { id: "audit", label: "Audit Log", icon: ScrollText },
  { id: "metrics", label: "Metrics", icon: Activity },
  { id: "usage", label: "Usage", icon: Zap },
  { id: "settings", label: "Settings", icon: Settings },
] as const;

type AdminTab = typeof adminTabs[number]["id"];

type TableRow<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
type PaymentRow = Pick<TableRow<"payments">, "id" | "booking_id" | "customer_id" | "artist_id" | "amount_minor" | "currency" | "payment_type" | "status" | "provider" | "provider_order_id" | "provider_payment_id" | "created_at">;
type ArtistRow = TableRow<"artists">;
type BookingWithRelations = TableRow<"bookings"> & {
  artists: Pick<ArtistRow, "name"> | null;
};
type ReelWithArtist = TableRow<"reels"> & { artists: Pick<ArtistRow, "name"> | null };
type FeaturedArtistWithArtist = TableRow<"featured_artists"> & {
  artists: Pick<ArtistRow, "name" | "avatar_url" | "specialty"> | null;
};
type ContentReportRow = TableRow<"content_reports">;
type AuditLogRow = TableRow<"admin_audit_log">;
type ReviewMediaItem = { id: string; url: string; approved: boolean; caption: string | null };


// AddArtistDialog moved to its own lazy chunk for smaller initial admin bundle.

const AdminPanel = () => {
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const { signOut, user, roles } = useAuth();
  const [dbArtists, setDbArtists] = useState<ArtistRow[]>([]);
  const [dbBookings, setDbBookings] = useState<BookingWithRelations[]>([]);
  const [dbReels, setDbReels] = useState<TableRow<"reels">[]>([]);
  const [dbPayments, setDbPayments] = useState<PaymentRow[]>([]);
  const [flaggedReels, setFlaggedReels] = useState<ReelWithArtist[]>([]);
  const [contentReports, setContentReports] = useState<ContentReportRow[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLogRow[]>([]);
  const [featuredArtists, setFeaturedArtists] = useState<FeaturedArtistWithArtist[]>([]);
  const [reviewMedia, setReviewMedia] = useState<Record<string, ReviewMediaItem[]>>({});
  const [pendingPortfolioMedia, setPendingPortfolioMedia] = useState<Record<string, ReviewMediaItem[]>>({});
  const [adminNote, setAdminNote] = useState<Record<string, string>>({});
  const [messageEvidence, setMessageEvidence] = useState<{ reportId: string; payload: Json } | null>(null);
  const [evidenceLoading, setEvidenceLoading] = useState<string | null>(null);
  const [rejectDialog, setRejectDialog] = useState<{ id: string; caption: string } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [artistRejectDialog, setArtistRejectDialog] = useState<{ id: string; name: string } | null>(null);
  const [artistRejectReason, setArtistRejectReason] = useState("");

  const { session } = useAuth();
  const isAdmin = roles.includes("admin");
  const [serverAdmin, setServerAdmin] = useState<boolean | null>(null);

  // Server-verified admin gate before any data fetch
  useEffect(() => {
    if (!session) return;
    (async () => {
      const { data, error } = await supabase.functions.invoke("verify-admin", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const ok = !error && (data as { isAdmin?: boolean } | null)?.isAdmin === true;
      setServerAdmin(ok);
      if (!ok) toast.error("Admin access denied");
    })();
  }, [session]);

  const fetchData = useCallback(async () => {
    if (!serverAdmin) return;
    const [artistsRes, bookingsRes, reelsRes, paymentsRes, flaggedRes, auditRes, fArtRes, ugcRes] = await Promise.all([
      supabase.from("artists").select("*").order("created_at", { ascending: false }),
      supabase.from("bookings").select("*, artists(name)").order("created_at", { ascending: false }),
      supabase.from("reels").select("*").order("created_at", { ascending: false }),
      supabase.from("payments").select("id,booking_id,customer_id,artist_id,amount_minor,currency,payment_type,status,provider,provider_order_id,provider_payment_id,created_at").eq("status", "captured"),
      supabase.from("reels").select("*, artists(name)").in("moderation_status", ["flagged", "pending"]).order("created_at", { ascending: false }),
      supabase.from("admin_audit_log").select("*").order("created_at", { ascending: false }).limit(200),
      supabase.from("featured_artists").select("*, artists(name, avatar_url, specialty)").order("priority", { ascending: false }),
      supabase.from("content_reports").select("*").order("created_at", { ascending: false }).limit(200),
    ]);
    const queryError = artistsRes.error || bookingsRes.error || reelsRes.error || paymentsRes.error ||
      flaggedRes.error || auditRes.error || fArtRes.error || ugcRes.error;
    if (queryError) {
      toast.error("Some admin data could not be loaded. Check your admin permissions and retry.");
      return;
    }
    setDbArtists((artistsRes.data || []) as ArtistRow[]);
    setDbBookings((bookingsRes.data || []) as BookingWithRelations[]);
    setDbReels((reelsRes.data || []) as TableRow<"reels">[]);
    setDbPayments(paymentsRes.data || []);
    setFlaggedReels((flaggedRes.data || []) as ReelWithArtist[]);
    setAuditLog((auditRes.data || []) as AuditLogRow[]);
    setFeaturedArtists((fArtRes.data || []) as FeaturedArtistWithArtist[]);
    setContentReports((ugcRes.data || []) as ContentReportRow[]);

    const reviewIds = (artistsRes.data || []).map(artist => artist.id);
    if (reviewIds.length) {
      const { data: mediaData, error: mediaError } = await supabase.functions.invoke("admin-artist-review-media", {
        body: { artist_ids: reviewIds },
      });
      if (mediaError) {
        setReviewMedia({});
        setPendingPortfolioMedia({});
        toast.error("Artist review media is unavailable until the admin media function is deployed");
      } else {
        const allMedia = (mediaData?.portfolios || {}) as Record<string, ReviewMediaItem[]>;
        const applicationMedia: Record<string, ReviewMediaItem[]> = {};
        const pendingMedia: Record<string, ReviewMediaItem[]> = {};
        for (const artist of artistsRes.data || []) {
          const items = allMedia[artist.id] || [];
          if (artist.status === "pending" || artist.status === "suspended") {
            applicationMedia[artist.id] = items;
          } else if (artist.status === "active" && items.length) {
            pendingMedia[artist.id] = items.filter(item => !item.approved);
          }
        }
        setReviewMedia(applicationMedia);
        setPendingPortfolioMedia(pendingMedia);
      }
    } else {
      setReviewMedia({});
      setPendingPortfolioMedia({});
    }
  }, [serverAdmin]);

  useEffect(() => { if (serverAdmin) void fetchData(); }, [serverAdmin, fetchData]);

  if (serverAdmin === false) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="text-center">
          <Shield className="w-10 h-10 text-destructive mx-auto mb-3" />
          <h1 className="font-heading text-xl font-bold text-foreground mb-1">403 — Forbidden</h1>
          <p className="text-muted-foreground text-sm">Admin access required.</p>
        </div>
      </div>
    );
  }

  const totalRevenue = dbPayments.reduce((sum, payment) => sum + payment.amount_minor / 100, 0);
  const pendingCount = dbBookings.filter(booking => ["held", "awaiting_payment", "pending"].includes(booking.status)).length;
  const artistApplications = dbArtists.filter(artist => artist.status === "pending" || artist.status === "suspended");

  const writeAudit = async (action: string, target_type: string, target_id: string, reason?: string, metadata?: Json) => {
    if (!user) return;
    const { error } = await supabase.rpc("admin_write_audit", {
      p_action: action,
      p_target_type: target_type,
      p_target_id: target_id,
      p_reason: reason || null,
      p_metadata: metadata || {},
    });
    if (error) toast.error("Could not write admin audit entry");
  };

  const handleDeleteReel = async (id: string) => {
    if (!isAdmin) { toast.error("Admin access required"); return; }
    const { error } = await supabase.rpc("admin_remove_reel", {
      p_reel_id: id,
      p_reason: "Removed by admin from the reels manager",
    });
    if (error) { toast.error(error.message || "Failed to remove reel"); return; }
    toast.success("Reel removed");
    setDbReels(prev => prev.filter(r => r.id !== id));
    fetchData();
  };

  const handleApproveArtist = async (artist: ArtistRow) => {
    if (!isAdmin) return;
    if ((reviewMedia[artist.id] || []).length < 2) {
      toast.error("Two portfolio photos are required before approval");
      return;
    }
    const { error } = await supabase.rpc("admin_review_artist", {
      p_artist_id: artist.id,
      p_decision: "approve",
      p_reason: null,
    });
    if (error) { toast.error(error.message || "Could not approve artist"); return; }
    toast.success(`${artist.name || "Artist"} approved`);
    await fetchData();
  };

  const handleRejectArtist = async () => {
    if (!isAdmin || !artistRejectDialog || artistRejectReason.trim().length < 3) return;
    const { error } = await supabase.rpc("admin_review_artist", {
      p_artist_id: artistRejectDialog.id,
      p_decision: "reject",
      p_reason: artistRejectReason.trim(),
    });
    if (error) { toast.error(error.message || "Could not return application"); return; }
    toast.success("Application returned to the artist");
    setArtistRejectDialog(null);
    setArtistRejectReason("");
    fetchData();
  };

  const handleReviewPortfolioItem = async (itemId: string, decision: "approve" | "reject") => {
    if (!isAdmin) { toast.error("Admin access required"); return; }
    const { error } = await supabase.rpc("admin_review_portfolio_item", {
      p_item_id: itemId,
      p_decision: decision,
      p_reason: decision === "reject" ? "Rejected during admin portfolio review" : null,
    });
    if (error) { toast.error(error.message || "Could not review portfolio item"); return; }
    toast.success(decision === "approve" ? "Portfolio photo approved" : "Portfolio photo rejected");
    await fetchData();
  };

  const handleApproveReel = async (id: string) => {
    if (!isAdmin) { toast.error("Admin access required"); return; }
    const { error } = await supabase.rpc("admin_review_reel", {
      p_reel_id: id,
      p_decision: "approve",
      p_reason: null,
    });
    if (error) { toast.error(error.message || "Failed to approve"); return; }
    toast.success("Reel approved");
    setFlaggedReels(prev => prev.filter(r => r.id !== id));
    fetchData();
  };

  const handleRejectReel = async () => {
    if (!isAdmin || !rejectDialog) return;
    if (!rejectReason.trim()) { toast.error("Please provide a reason"); return; }
    const { id } = rejectDialog;
    const { error } = await supabase.rpc("admin_review_reel", {
      p_reel_id: id,
      p_decision: "reject",
      p_reason: rejectReason.trim(),
    });
    if (error) { toast.error(error.message || "Failed to reject"); return; }
    toast.success("Reel rejected & removed");
    setFlaggedReels(prev => prev.filter(r => r.id !== id));
    setRejectDialog(null);
    setRejectReason("");
    fetchData();
  };

  const handlePromoteToFeatured = async (artistId: string) => {
    if (!isAdmin) { toast.error("Admin only"); return; }
    const artist = dbArtists.find(item => item.id === artistId);
    if (!artist || artist.status !== "active" || !artist.available) {
      toast.error("Only active, available artists can be manually featured");
      return;
    }
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);
    const { error } = await supabase.rpc("admin_set_featured_artist", {
      p_artist_id: artistId,
      p_active: true,
      p_priority: 10,
      p_expires_at: expiresAt.toISOString(),
    });
    if (error) { toast.error(error.message || "Failed to feature artist"); return; }
    toast.success("Artist featured for 30 days");
    await fetchData();
  };

  const handleToggleFeatured = async (artistId: string, active: boolean, priority: number) => {
    if (!isAdmin) return;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);
    const { error } = await supabase.rpc("admin_set_featured_artist", {
      p_artist_id: artistId,
      p_active: !active,
      p_priority: priority,
      p_expires_at: active ? null : expiresAt.toISOString(),
    });
    if (error) { toast.error(error.message || "Could not update featured placement"); return; }
    toast.success(active ? "Featured placement paused" : "Featured placement resumed for 30 days");
    await fetchData();
  };

  const viewMessageEvidence = async (reportId: string) => {
    setEvidenceLoading(reportId);
    const { data, error } = await supabase.rpc("admin_get_message_report_evidence", { p_report_id: reportId });
    setEvidenceLoading(null);
    if (error || !data) {
      toast.error("Could not load preserved message evidence.");
      return;
    }
    setMessageEvidence({ reportId, payload: data as Json });
  };

  const handleContentReport = async (r: ContentReportRow, action: "remove" | "dismiss") => {
    if (!isAdmin || !user) { toast.error("Admin access required"); return; }
    if (action === "remove") {
      const reason = adminNote[r.id] || "Removed after content report review";
      if (r.content_type === "reel") {
        const { data, error } = await supabase.rpc("admin_remove_reel", {
          p_reel_id: r.content_id,
          p_reason: reason,
        });
        if (error || data !== true) { toast.error(error?.message || "Could not remove reported reel"); return; }
        toast.success("Reported reel removed from public moderation");
      } else if (r.content_type === "design") {
        const { data, error } = await supabase.rpc("admin_set_design_visibility", {
          p_design_id: r.content_id,
          p_is_public: false,
          p_reason: reason,
        });
        if (error || data !== true) { toast.error(error?.message || "Could not unpublish reported design"); return; }
        toast.success("Reported design unpublished");
      } else {
        toast.error("Artist and message reports require manual review; no automatic removal was performed.");
        return;
      }
    } else {
      await writeAudit("content_report_dismissed", r.content_type, r.content_id, adminNote[r.id] || undefined);
      toast.success("Report dismissed");
    }
    const { error: reportError } = await supabase.from("content_reports").update({
      status: action === "remove" ? "resolved" : "dismissed",
      admin_notes: adminNote[r.id] || null,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
    }).eq("id", r.id);
    if (reportError) { toast.error("Could not update report status"); return; }
    await fetchData();
  };

  const handleLogout = async () => { await signOut(); };


  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed left-0 top-0 bottom-0 w-64 bg-card border-r border-border p-6 hidden md:flex flex-col">
        <div className="mb-8">
          <h1 className="font-heading text-lg font-bold">T<span className="text-gradient-gold">art</span></h1>
          <p className="text-gold text-xs mt-1">Admin Panel</p>
        </div>
        <nav className="space-y-1 flex-1">
          {adminTabs.map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors ${activeTab === tab.id ? "bg-gold/10 text-gold" : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"}`}>
              <tab.icon className="w-4 h-4" /> {tab.label}
              {tab.id === "moderation" && flaggedReels.length > 0 && (
                <span className="ml-auto bg-destructive text-destructive-foreground text-xs rounded-full w-5 h-5 flex items-center justify-center">{flaggedReels.length}</span>
              )}
              {tab.id === "applications" && artistApplications.length > 0 && (
                <span className="ml-auto bg-gold text-primary-foreground text-xs rounded-full w-5 h-5 flex items-center justify-center">{artistApplications.length}</span>
              )}
              {tab.id === "ugc" && contentReports.filter(r => r.status === "pending").length > 0 && (
                <span className="ml-auto bg-destructive text-destructive-foreground text-xs rounded-full w-5 h-5 flex items-center justify-center">{contentReports.filter(r => r.status === "pending").length}</span>
              )}
            </button>
          ))}
        </nav>
        <button onClick={handleLogout} className="flex items-center gap-2 text-muted-foreground hover:text-foreground text-sm mt-4"><LogOut className="w-4 h-4" /> Logout</button>
      </aside>

      <div className="md:hidden bg-card border-b border-border p-4">
        <div className="flex items-center justify-between mb-3">
          <h1 className="font-heading text-lg font-bold">T<span className="text-gradient-gold">art</span> <span className="text-gold text-xs">Admin</span></h1>
          <button onClick={handleLogout} className="text-muted-foreground text-sm">Logout</button>
        </div>
        <div className="flex gap-1 overflow-x-auto">
          {adminTabs.map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs whitespace-nowrap ${activeTab === tab.id ? "bg-gold/10 text-gold" : "text-muted-foreground"}`}>
              <tab.icon className="w-3.5 h-3.5" /> {tab.label}
            </button>
          ))}
        </div>
      </div>

      <main className="md:ml-64 p-6 md:p-8">
        {activeTab === "overview" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground mb-6">Dashboard</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              {[
                { label: "Total Revenue", value: `₹${totalRevenue.toLocaleString()}`, icon: IndianRupee, color: "text-gold" },
                { label: "Total Bookings", value: dbBookings.length.toString(), icon: CalendarDays, color: "text-foreground" },
                { label: "Active Artists", value: dbArtists.filter(a => a.available).length.toString(), icon: Users, color: "text-emerald-400" },
                { label: "Pending", value: pendingCount.toString(), icon: TrendingUp, color: "text-gold" },
              ].map(stat => (
                <div key={stat.label} className="bg-card rounded-lg border border-border p-5">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-muted-foreground text-sm">{stat.label}</p>
                    <stat.icon className={`w-4 h-4 ${stat.color}`} />
                  </div>
                  <p className={`font-heading text-2xl font-bold ${stat.color}`}>{stat.value}</p>
                </div>
              ))}
            </div>
            {flaggedReels.length > 0 && (
              <div className="bg-destructive/5 border border-destructive/20 rounded-lg p-4 mb-6 cursor-pointer" onClick={() => setActiveTab("moderation")}>
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-destructive" />
                  <p className="text-foreground text-sm font-medium">{flaggedReels.length} reel{flaggedReels.length > 1 ? "s" : ""} awaiting moderation</p>
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-card rounded-lg border border-border p-6">
                <h3 className="text-foreground font-medium mb-4">Recent Bookings</h3>
                {dbBookings.length === 0 && <p className="text-muted-foreground text-sm">No bookings yet.</p>}
                {dbBookings.slice(0, 4).map(b => (
                  <div key={b.id} className="flex items-center justify-between py-3 border-b border-border last:border-0">
                    <div>
                      <p className="text-foreground text-sm">Customer {b.customer_id.slice(0, 8)}</p>
                      <p className="text-muted-foreground text-xs">{new Date(b.starts_at).toLocaleString("en-IN")} · {b.artists?.name || "Artist"}</p>
                    </div>
                    <span className={`text-xs px-2 py-1 rounded-full ${b.status === "confirmed" ? "bg-emerald-500/10 text-emerald-400" : b.status === "pending" ? "bg-gold/10 text-gold" : b.status === "completed" ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>{b.status}</span>
                  </div>
                ))}
              </div>
              <div className="bg-card rounded-lg border border-border p-6">
                <h3 className="text-foreground font-medium mb-4">Top Artists</h3>
                {dbArtists.filter(artist => artist.status === "active").slice(0, 4).map(a => (
                  <div key={a.id} className="flex items-center gap-3 py-3 border-b border-border last:border-0">
                    <img src={a.avatar_url || "https://via.placeholder.com/40"} alt={a.name} className="w-8 h-8 rounded-full object-cover border border-gold/20" />
                    <div className="flex-1">
                      <p className="text-foreground text-sm font-medium">{a.name}</p>
                      <p className="text-muted-foreground text-xs">{a.specialty}</p>
                    </div>
                    <span className="text-muted-foreground text-xs">{a.available ? "Available" : "Unavailable"}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "artists" && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-heading text-2xl font-bold text-foreground">Manage Artists</h2>
              <Suspense fallback={<Button variant="gold" size="sm" disabled>Loading…</Button>}>
                <AddArtistDialog onAdded={fetchData} />
              </Suspense>
            </div>
            <div className="bg-card rounded-lg border border-border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">Artist</th>
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">Studio</th>
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">Specialty</th>
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">Rate</th>
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">State / OG</th>
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dbArtists.map(a => (
                      <tr key={a.id} className="border-b border-border last:border-0 hover:bg-secondary/30 transition-colors">
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <img src={a.avatar_url || "https://via.placeholder.com/40"} alt={a.name} className="w-8 h-8 rounded-full object-cover" />
                            <span className="text-foreground text-sm font-medium">{a.name}</span>
                          </div>
                        </td>
                        <td className="p-4 text-muted-foreground text-sm">{a.studio_name || "—"}</td>
                        <td className="p-4 text-gold text-sm">{a.specialty || "—"}</td>
                        <td className="p-4 text-foreground text-sm">₹{a.hourly_rate}/hr</td>
                        <td className="p-4 text-muted-foreground text-sm">{a.state || "—"}{a.og_state_rank ? ` · #${a.og_state_rank}` : " · OG pending"}</td>
                        <td className="p-4"><span className={`text-xs px-2 py-1 rounded-full ${a.status === "active" ? "bg-emerald-500/10 text-emerald-400" : a.status === "pending" ? "bg-gold/10 text-gold" : "bg-destructive/10 text-destructive"}`}>{a.status}{a.available ? " · available" : ""}</span></td>
                      </tr>
                    ))}
                    {dbArtists.length === 0 && (
                      <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No artists yet. Add one above.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === "bookings" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground mb-6">All Bookings</h2>
            <div className="bg-card rounded-lg border border-border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">Customer</th>
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">Date</th>
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">Style</th>
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">Cover Paid</th>
                      <th className="text-left text-muted-foreground text-xs uppercase tracking-wider p-4">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dbBookings.map(b => (
                      <tr key={b.id} className="border-b border-border last:border-0 hover:bg-secondary/30 transition-colors">
                        <td className="p-4 text-foreground text-sm">{b.customer_id.slice(0, 8)}</td>
                        <td className="p-4 text-muted-foreground text-sm">{new Date(b.starts_at).toLocaleString("en-IN")}</td>
                        <td className="p-4 text-gold text-sm">{b.artists?.name || "—"}</td>
                        <td className="p-4"><span className={`text-xs px-2 py-1 rounded-full ${b.cover_charge_paid ? "bg-emerald-500/10 text-emerald-400" : "bg-destructive/10 text-destructive"}`}>{b.cover_charge_paid ? "Paid" : "Unpaid"}</span></td>
                        <td className="p-4"><span className={`text-xs px-2 py-1 rounded-full ${b.status === "confirmed" ? "bg-emerald-500/10 text-emerald-400" : b.status === "pending" ? "bg-gold/10 text-gold" : b.status === "completed" ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>{b.status}</span></td>
                      </tr>
                    ))}
                    {dbBookings.length === 0 && (
                      <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">No bookings yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === "applications" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground mb-2">Artist Applications</h2>
            <p className="text-muted-foreground text-sm mb-6">Review identity details, rates, and at least two examples of the artist’s own work.</p>
            {artistApplications.length === 0 ? (
              <div className="bg-card rounded-lg border border-border p-12 text-center">
                <ShieldCheck className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                <p className="text-foreground font-medium">All applications reviewed</p>
              </div>
            ) : (
              <div className="space-y-5">
                {artistApplications.map(artist => (
                  <div key={artist.id} className="bg-card rounded-lg border border-border p-5">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-heading text-lg font-semibold text-foreground">{artist.name}</h3>
                          <span className={`text-xs px-2 py-1 rounded-full capitalize ${artist.status === "suspended" ? "bg-destructive/10 text-destructive" : "bg-gold/10 text-gold"}`}>{artist.status}</span>
                        </div>
                        <p className="text-gold text-sm">{artist.specialty || "Specialty not set"} · ₹{artist.hourly_rate}/hr</p>
                        <p className="text-muted-foreground text-xs mt-1">{artist.studio_name || "Independent artist"} · Submitted {new Date(artist.created_at).toLocaleString()}</p>
                        {artist.bio && <p className="text-muted-foreground text-sm mt-3 max-w-2xl">{artist.bio}</p>}
                        {artist.rejection_reason && <p className="text-destructive text-sm mt-2">Previous feedback: {artist.rejection_reason}</p>}
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <Button size="sm" variant="gold" className="gap-1" disabled={(reviewMedia[artist.id] || []).length < 2} onClick={() => handleApproveArtist(artist)}><Check className="w-3.5 h-3.5" /> Approve</Button>
                        <Button size="sm" variant="outline" className="gap-1 border-destructive/50 text-destructive" onClick={() => { setArtistRejectDialog({ id: artist.id, name: artist.name || "Artist" }); setArtistRejectReason(""); }}><X className="w-3.5 h-3.5" /> Reject</Button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {(reviewMedia[artist.id] || []).map((item, index) => <img key={item.id} src={item.url} alt={`${artist.name || "Artist"} work ${index + 1}`} width={400} height={400} loading="lazy" decoding="async" className="w-full aspect-square object-cover rounded-md border border-border" />)}
                    </div>
                    {(reviewMedia[artist.id] || []).length < 2 && <p className="text-gold text-xs mt-3">Waiting for at least two portfolio photos. Approval is locked.</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "portfolio" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground mb-2">Pending portfolio photos</h2>
            <p className="text-muted-foreground text-sm mb-6">New photos from approved artists stay private until an administrator approves them.</p>
            {Object.keys(pendingPortfolioMedia).length === 0 && <p className="text-muted-foreground">No pending portfolio photos.</p>}
            <div className="space-y-6">
              {dbArtists.filter(artist => (pendingPortfolioMedia[artist.id] || []).length > 0).map(artist => (
                <section key={artist.id} className="bg-card border border-border rounded-lg p-5">
                  <h3 className="font-medium text-foreground mb-4">{artist.name || "Artist"} · {artist.studio_name || "Independent"}</h3>
                  <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
                    {(pendingPortfolioMedia[artist.id] || []).map(item => (
                      <article key={item.id} className="border border-border rounded-md overflow-hidden">
                        <img src={item.url} alt={item.caption || "Pending portfolio photo"} width={400} height={400} loading="lazy" decoding="async" className="w-full aspect-square object-cover" />
                        <div className="p-3 space-y-2">
                          {item.caption && <p className="text-xs text-muted-foreground line-clamp-2">{item.caption}</p>}
                          <Button size="sm" variant="gold" className="w-full" onClick={() => handleReviewPortfolioItem(item.id, "approve")}>Approve</Button>
                          <Button size="sm" variant="outline" className="w-full text-destructive" onClick={() => handleReviewPortfolioItem(item.id, "reject")}>Reject</Button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>
        )}

        {activeTab === "reels" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground mb-6">Manage Reels</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {dbReels.map(reel => (
                <div key={reel.id} className="relative aspect-[9/16] rounded-lg overflow-hidden border border-border group">
                  <video src={reel.video_url} poster={reel.thumbnail_url} className="w-full h-full object-cover" muted />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3">
                    <p className="text-white text-xs line-clamp-2">{reel.caption || "No caption"}</p>
                    <p className="text-white/50 text-xs mt-1">{reel.source}</p>
                  </div>
                  <button onClick={() => handleDeleteReel(reel.id)} className="absolute top-2 right-2 bg-destructive/80 hover:bg-destructive rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Trash2 className="w-3.5 h-3.5 text-white" />
                  </button>
                </div>
              ))}
              {dbReels.length === 0 && <p className="text-muted-foreground col-span-full text-center py-8">No reels uploaded yet.</p>}
            </div>
          </div>
        )}

        {activeTab === "moderation" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground mb-2">Moderation Queue</h2>
            <p className="text-muted-foreground text-sm mb-6">Reels flagged by AI moderation for manual review</p>
            {flaggedReels.length === 0 ? (
              <div className="bg-card rounded-lg border border-border p-12 text-center">
                <Shield className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                <p className="text-foreground font-medium">All clear!</p>
                <p className="text-muted-foreground text-sm mt-1">No reels pending moderation</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {flaggedReels.map(reel => (
                  <div key={reel.id} className="bg-card rounded-lg border border-destructive/30 overflow-hidden">
                    <div className="relative aspect-video">
                      <video src={reel.video_url} poster={reel.thumbnail_url} className="w-full h-full object-cover" muted controls />
                    </div>
                    <div className="p-4">
                      <p className="text-foreground text-sm font-medium mb-1">{reel.caption || "No caption"}</p>
                      <p className="text-muted-foreground text-xs mb-1">By: {reel.artists?.name || "Unknown"}</p>
                      <p className="text-muted-foreground text-xs mb-3">Source: {reel.source} · {new Date(reel.created_at).toLocaleDateString()}</p>
                      <div className="flex gap-2">
                        <Button size="sm" variant="gold" className="flex-1 gap-1" onClick={() => handleApproveReel(reel.id)}>
                          <Check className="w-3.5 h-3.5" /> Approve
                        </Button>
                        <Button size="sm" variant="outline" className="flex-1 gap-1 border-destructive/50 text-destructive hover:bg-destructive/10" onClick={() => { setRejectDialog({ id: reel.id, caption: reel.caption || "Untitled" }); setRejectReason(""); }}>
                          <X className="w-3.5 h-3.5" /> Reject
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "designs" && serverAdmin && (
          <Suspense fallback={<p className="text-muted-foreground">Loading designs…</p>}><DesignVisibilityPanel /></Suspense>
        )}

        {activeTab === "ugc" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground mb-2">Content Reports</h2>
            <p className="text-muted-foreground text-sm mb-6">Reports on reels, artist profiles and conversations — 24-hour review SLA</p>
            {contentReports.length === 0 ? (
              <div className="bg-card rounded-lg border border-border p-12 text-center">
                <Shield className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-muted-foreground text-sm">No content reports yet.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {contentReports.map(r => (
                  <div key={r.id} className="bg-card rounded-lg border border-border p-4">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div>
                        <p className="text-foreground font-medium text-sm">
                          <span className="uppercase text-[10px] tracking-wider text-gold mr-2">{r.content_type}</span>
                          {r.reason}
                        </p>
                        <p className="text-muted-foreground text-xs mt-0.5">
                          {new Date(r.created_at).toLocaleString()} · reporter <span className="font-mono">{String(r.reporter_id).slice(0, 8)}</span> · target <span className="font-mono">{String(r.content_id).slice(0, 8)}</span>
                        </p>
                        {r.details && <p className="text-muted-foreground text-xs mt-2">{r.details}</p>}
                      </div>
                      <span className={`text-xs px-2 py-1 rounded-full capitalize ${r.status === "resolved" ? "bg-emerald-500/10 text-emerald-400" : r.status === "dismissed" ? "bg-muted text-muted-foreground" : "bg-gold/10 text-gold"}`}>{r.status}</span>
                    </div>
                    {r.content_type === "message" && (
                      <div className="mt-3">
                        <Button size="sm" variant="outline" onClick={() => void viewMessageEvidence(r.id)} disabled={evidenceLoading === r.id}>
                          {evidenceLoading === r.id ? "Loading evidence…" : "View preserved chat evidence"}
                        </Button>
                      </div>
                    )}
                    {r.status === "pending" && (
                      <div className="mt-3 space-y-2">
                        <Textarea value={adminNote[r.id] || ""} onChange={(e) => setAdminNote(p => ({ ...p, [r.id]: e.target.value }))} placeholder="Internal note (optional)" className="bg-secondary border-border min-h-[50px] text-sm" />
                        <div className="flex flex-wrap items-center gap-2">
                          {(r.content_type === "reel" || r.content_type === "design") ? (
                            <Button size="sm" variant="outline" className="gap-1 border-destructive/50 text-destructive hover:bg-destructive/10" onClick={() => handleContentReport(r, "remove")}>
                              <Trash2 className="w-3.5 h-3.5" /> Take down
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">Manual review required for this report type.</span>
                          )}
                          <Button size="sm" variant="outline" className="gap-1" onClick={() => handleContentReport(r, "dismiss")}>
                            <X className="w-3.5 h-3.5" /> Dismiss
                          </Button>
                        </div>
                      </div>
                    )}
                    {r.admin_notes && <p className="text-muted-foreground text-xs mt-2 italic">Note: {r.admin_notes}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <Dialog open={!!messageEvidence} onOpenChange={(open) => { if (!open) setMessageEvidence(null); }}>
          <DialogContent className="bg-card border-border max-w-2xl">
            <DialogHeader><DialogTitle className="font-heading text-foreground">Preserved message evidence</DialogTitle></DialogHeader>
            {messageEvidence && (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">Access is recorded in the admin audit log. Handle this material as confidential case evidence.</p>
                <pre className="max-h-[60vh] overflow-auto rounded-md bg-secondary p-3 text-xs whitespace-pre-wrap break-words">{JSON.stringify(messageEvidence.payload, null, 2)}</pre>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {activeTab === "audit" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground mb-2">Admin Audit Log</h2>
            <p className="text-muted-foreground text-sm mb-6">Recent admin actions across the platform</p>
            <div className="bg-card rounded-lg border border-border overflow-hidden">
              {auditLog.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-12">No admin actions recorded yet.</p>
              ) : (
                <div className="divide-y divide-border">
                  {auditLog.map(entry => (
                    <div key={entry.id} className="p-4 flex items-start gap-3">
                      <div className={`w-2 h-2 rounded-full mt-2 flex-shrink-0 ${entry.action.includes("approved") ? "bg-emerald-400" : entry.action.includes("rejected") || entry.action.includes("deleted") ? "bg-destructive" : "bg-gold"}`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-foreground text-sm font-medium">{entry.action.replace(/_/g, " ")}</p>
                        <p className="text-muted-foreground text-xs mt-0.5">
                          {entry.target_type} · <span className="font-mono">{String(entry.target_id).slice(0, 8)}</span> · admin <span className="font-mono">{String(entry.admin_id).slice(0, 8)}</span>
                        </p>
                        {entry.reason && <p className="text-muted-foreground text-xs mt-1 italic">Reason: {entry.reason}</p>}
                      </div>
                      <span className="text-muted-foreground text-xs whitespace-nowrap">{new Date(entry.created_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>
        )}


        {activeTab === "featured" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground mb-2">Featured Artists</h2>
            <p className="text-muted-foreground text-sm mb-6">Manually managed featured placements.</p>

            <div className="bg-card rounded-lg border border-border p-5 mb-8">
              <h3 className="text-foreground font-medium mb-4">Currently Featured</h3>
              {featuredArtists.length === 0 ? (
                <p className="text-muted-foreground text-sm">No artists featured.</p>
              ) : (
                <div className="space-y-2">
                  {featuredArtists.map(f => (
                    <div key={f.id} className="flex items-center gap-3 p-3 rounded-lg border border-border">
                      <img src={f.artists?.avatar_url || "https://via.placeholder.com/40"} alt={f.artists?.name} className="w-9 h-9 rounded-full object-cover border border-gold/30" />
                      <div className="flex-1 min-w-0">
                        <p className="text-foreground text-sm font-medium truncate">{f.artists?.name}</p>
                        <p className="text-muted-foreground text-xs">Priority {f.priority} · {f.active ? "Active" : "Paused"}</p>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => handleToggleFeatured(f.artist_id, f.active, f.priority)}>{f.active ? "Pause" : "Resume"}</Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-card rounded-lg border border-border p-5">
              <h3 className="text-foreground font-medium mb-3">Manually Feature an Artist</h3>
              <p className="text-muted-foreground text-xs mb-3">Pick from artists below to feature directly.</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-80 overflow-y-auto">
                {dbArtists.map(a => (
                  <div key={a.id} className="flex items-center gap-3 p-2 rounded border border-border">
                    <img src={a.avatar_url || "https://via.placeholder.com/32"} alt={a.name} className="w-8 h-8 rounded-full object-cover" />
                    <div className="flex-1 min-w-0">
                      <p className="text-foreground text-sm truncate">{a.name}</p>
                      <p className="text-muted-foreground text-xs truncate">{a.specialty}</p>
                    </div>
                    <Button size="sm" variant="gold" disabled={a.status !== "active" || !a.available} onClick={() => handlePromoteToFeatured(a.id)}>Feature</Button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "metrics" && (
          <Suspense fallback={<p className="text-muted-foreground text-sm">Loading metrics…</p>}>
            <PerfMetricsPanel />
          </Suspense>
        )}

        {activeTab === "usage" && (
          <Suspense fallback={<p className="text-muted-foreground text-sm">Loading usage…</p>}>
            <UsageHotspotsPanel />
          </Suspense>
        )}


        {activeTab === "settings" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground mb-6">Settings</h2>
            <Suspense fallback={<p className="text-muted-foreground text-sm">Loading settings...</p>}>
              <PlatformSettingsPanel />
            </Suspense>
          </div>
        )}
      </main>

      <Dialog open={!!artistRejectDialog} onOpenChange={(open) => { if (!open) { setArtistRejectDialog(null); setArtistRejectReason(""); } }}>
        <DialogContent className="bg-card border-border">
          <DialogHeader><DialogTitle>Return artist application</DialogTitle></DialogHeader>
          <p className="text-muted-foreground text-sm">Tell {artistRejectDialog?.name} what needs to change before approval.</p>
          <Textarea aria-label="Artist rejection reason" value={artistRejectReason} maxLength={1500} onChange={event => setArtistRejectReason(event.target.value)} placeholder="Reason for rejection" />
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setArtistRejectDialog(null)}>Cancel</Button>
            <Button variant="gold" disabled={artistRejectReason.trim().length < 3} onClick={handleRejectArtist}>Return application</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!rejectDialog} onOpenChange={(o) => { if (!o) { setRejectDialog(null); setRejectReason(""); } }}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle className="font-heading text-foreground">Reject Reel</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            <p className="text-muted-foreground text-sm">Reason for rejecting <span className="text-foreground">"{rejectDialog?.caption}"</span>. Saved to the audit log.</p>
            <Textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="e.g. Non-tattoo content, inappropriate imagery, low quality..." className="bg-secondary border-border min-h-[100px]" />
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => { setRejectDialog(null); setRejectReason(""); }}>Cancel</Button>
              <Button variant="gold" onClick={handleRejectReel} disabled={!rejectReason.trim()}>Confirm Reject</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminPanel;
