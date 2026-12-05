import { QuotesLoader } from "@/components/QuotesLoader";
import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarDays, Clock, MapPin, Search, Bell, LogOut, Compass, Heart, MessageSquare, Crown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Navbar } from "@/components/layout/Navbar";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { ReviewDialog } from "@/components/ReviewDialog";
import { MembershipBanner } from "@/components/MembershipBanner";
import { useMembership } from "@/hooks/useMembership";
import { toast } from "sonner";
import { usePublicArtists } from "@/hooks/usePublicArtists";
import { ArtistOgBadge } from "@/components/artist/ArtistOgBadge";
import type { Database } from "@/integrations/supabase/types";

type ArtistRow = Database["public"]["Tables"]["artists"]["Row"];
type DesignRequestRecord = Database["public"]["Tables"]["design_requests"]["Row"];
type DesignRequestRow = Pick<DesignRequestRecord, "id" | "brief" | "status" | "created_at" | "placement">;
type BookingWithRelations = Database["public"]["Tables"]["bookings"]["Row"] & {
  artists: Pick<ArtistRow, "name" | "avatar_url" | "studio_name" | "specialty"> | null;
  design_requests: Pick<DesignRequestRecord, "brief" | "placement" | "size_description"> | null;
};

const CustomerDashboard = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [bookings, setBookings] = useState<BookingWithRelations[]>([]);
  const { data: publicArtists = [] } = usePublicArtists();
  const [designRequests, setDesignRequests] = useState<DesignRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notifiedBookings, setNotifiedBookings] = useState<Set<string>>(new Set());
  const { isMember, chatsRemaining } = useMembership();

  useEffect(() => {
    if (!user) return;
    const fetchData = async () => {
      const [bookingsRes, requestsRes] = await Promise.all([
        supabase.from("bookings").select("*, artists(name, avatar_url, studio_name, specialty), design_requests(brief, placement, size_description)").eq("customer_id", user.id).order("created_at", { ascending: false }),
        supabase.from("design_requests").select("id, brief, status, created_at, placement").eq("customer_id", user.id).order("created_at", { ascending: false }).limit(5),
      ]);
      setBookings(bookingsRes.data || []);
      setDesignRequests(requestsRes.data || []);
      setLoading(false);
    };
    fetchData();
  }, [user]);

  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
  }, []);

  const sendPushNotification = useCallback((title: string, body: string) => {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body, icon: "/placeholder.svg" });
    }
  }, []);

  const checkReminders = useCallback(() => {
    const now = new Date();
    const activeBookings = bookings.filter(b => b.status === "confirmed" || b.status === "pending");
    activeBookings.forEach(booking => {
      const bookingDt = parseBookingDateTime(booking.starts_at);
      if (!bookingDt) return;
      const diffMins = (bookingDt.getTime() - now.getTime()) / 60000;
      const keys = [
        { mins: 60, key: `${booking.id}-60`, msg: "1 hour left!", desc: `${bookingBrief(booking)} appointment coming up!` },
        { mins: 30, key: `${booking.id}-30`, msg: "30 minutes left!", desc: `${bookingBrief(booking)} — get ready!` },
        { mins: 15, key: `${booking.id}-15`, msg: "15 minutes left!", desc: `${bookingBrief(booking)} — head to the studio!` },
      ];
      keys.forEach(({ mins, key, msg, desc }) => {
        if (diffMins <= mins && diffMins > (mins === 60 ? 30 : mins === 30 ? 15 : 0) && !notifiedBookings.has(key)) {
          toast.info(msg, { description: desc, duration: 10000 });
          sendPushNotification(msg, desc);
          setNotifiedBookings(prev => new Set(prev).add(key));
        }
      });
    });
  }, [bookings, notifiedBookings, sendPushNotification]);

  useEffect(() => {
    if (bookings.length === 0) return;
    checkReminders();
    const interval = setInterval(checkReminders, 60000);
    return () => clearInterval(interval);
  }, [bookings, checkReminders]);

  const parseBookingDateTime = (startsAt: string | null | undefined): Date | null => {
    if (!startsAt) return null;
    const date = new Date(startsAt);
    return Number.isNaN(date.getTime()) ? null : date;
  };

  const bookingBrief = (booking: { design_requests?: { brief?: string | null } | null }) =>
    String(booking.design_requests?.brief || "Booking request").replace(/^\[(Tattoo|Piercing)\]\s*/i, "");

  const formatBookingDate = (date: Date) =>
    new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" }).format(date);

  const formatBookingTime = (date: Date) =>
    new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).format(date);

  const bookingDateKey = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

  const activeBookings = bookings.filter(b => b.status === "confirmed" || b.status === "pending");
  const pastBookings = bookings.filter(b => b.status === "completed" || b.status === "cancelled");
  const hasActiveBookings = activeBookings.length > 0;

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <QuotesLoader />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="pt-20 pb-24 px-4 max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-8 pt-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-heading text-2xl md:text-3xl font-bold text-foreground">
                Welcome back{user?.user_metadata?.display_name ? `, ${user.user_metadata.display_name}` : ""}
              </h1>
              {isMember && <span className="text-xs bg-gold/10 text-gold px-2 py-0.5 rounded-full font-medium flex items-center gap-1"><Crown className="w-3 h-3" /> Premium</span>}
            </div>
            <p className="text-muted-foreground text-sm mt-1">Your art journey continues here</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => { signOut(); navigate("/"); }} className="text-muted-foreground gap-1">
            <LogOut className="w-4 h-4" /> Sign Out
          </Button>
        </div>

        {/* Membership upsell for non-members */}
        {!isMember && (
          <div className="mb-6">
            <MembershipBanner chatsRemaining={chatsRemaining} showChatTrigger />
          </div>
        )}

        {/* Active Bookings */}
        {hasActiveBookings && (
          <div className="mb-8">
            <div className="flex items-center gap-2 mb-4">
              <Bell className="w-4 h-4 text-gold animate-pulse" />
              <h2 className="font-heading text-lg font-semibold text-foreground">Active Bookings</h2>
            </div>
            <div className="space-y-4">
              {activeBookings.map(booking => {
                const bookingDt = parseBookingDateTime(booking.starts_at);
                const isToday = bookingDt && bookingDateKey(new Date()) === bookingDateKey(bookingDt);
                const artist = booking.artists;
                return (
                  <div key={booking.id} className={`bg-card rounded-xl border p-5 ${isToday ? "border-gold shadow-[0_0_20px_-5px_hsl(var(--gold)/0.3)]" : "border-border"}`}>
                    {isToday && (
                      <div className="flex items-center gap-1.5 mb-3">
                        <span className="w-2 h-2 rounded-full bg-gold animate-pulse" />
                        <span className="text-gold text-xs font-medium uppercase tracking-wider">Today's Appointment</span>
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                      {artist?.avatar_url && <img src={artist.avatar_url} alt={artist.name} className="w-14 h-14 rounded-full object-cover border-2 border-gold/30 flex-shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <h3 className="text-foreground font-medium text-lg">{bookingBrief(booking)}</h3>
                        <p className="text-muted-foreground text-sm">{artist?.name} · {artist?.studio_name}</p>
                        <div className="flex flex-wrap gap-3 mt-2 text-sm text-muted-foreground">
                          <span className="flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" /> {bookingDt ? formatBookingDate(bookingDt) : "Date unavailable"}</span>
                          <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {bookingDt ? formatBookingTime(bookingDt) : "Time unavailable"}</span>
                          <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {booking.design_requests?.placement || "Placement not specified"}</span>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <span className={`px-3 py-1 rounded-full text-xs font-medium ${booking.status === "confirmed" ? "bg-emerald-500/10 text-emerald-400" : "bg-gold/10 text-gold"}`}>{booking.status}</span>
                        {booking.cover_charge_paid && <span className="text-xs text-emerald-400">Cover charge paid</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
          {[
            { to: "/studios", icon: Search, label: "Browse Studios", desc: "Find artists near you" },
            { to: "/discover", icon: Compass, label: "Discover", desc: "Watch artist reels" },
            { to: "/favorites", icon: Heart, label: "Favorites", desc: "Saved artists & reels" },
            { to: "/chats", icon: MessageSquare, label: "Chats", desc: "AI & artist chats" },
          ].map(action => (
            <Link key={action.label} to={action.to} className="bg-card rounded-lg border border-border p-4 hover:border-gold/30 transition-all group">
              <action.icon className="w-5 h-5 text-gold mb-2 group-hover:scale-110 transition-transform" />
              <p className="text-foreground text-sm font-medium">{action.label}</p>
              <p className="text-muted-foreground text-xs mt-0.5">{action.desc}</p>
            </Link>
          ))}
        </div>

        {/* Design requests */}
        {designRequests.length > 0 && (
          <div className="mb-8">
            <div className="flex items-center gap-2 mb-4">
              <MessageSquare className="w-4 h-4 text-gold" />
              <h2 className="font-heading text-lg font-semibold text-foreground">Design Requests</h2>
            </div>
            <div className="space-y-3">
              {designRequests.map(request => (
                <div key={request.id} className="bg-card rounded-lg border border-border p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-foreground text-sm font-medium line-clamp-1">{request.brief || "Design request"}</p>
                    <p className="text-muted-foreground text-xs mt-0.5">{request.created_at ? new Date(request.created_at).toLocaleDateString("en-IN") : "Date unavailable"}{request.placement ? ` · ${request.placement}` : ""}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-xs bg-gold/10 text-gold">{request.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Nearby Artists */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-heading text-lg font-semibold text-foreground">Popular Artists</h2>
            <Link to="/studios" className="text-gold text-sm hover:underline">View all</Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {publicArtists.slice(0, 3).map(artist => (
              <Link key={artist.id} to={`/artist/${artist.id}`} className="bg-card rounded-lg border border-border p-4 hover:border-gold/30 transition-all group">
                <div className="flex items-center gap-3">
                  <img src={artist.avatar} alt={artist.name} className="w-12 h-12 rounded-full object-cover border border-gold/30" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5"><p className="text-foreground font-medium truncate">{artist.name}</p><ArtistOgBadge compact rank={artist.og_state_rank} /></div>
                    {artist.featured && <span className="text-[10px] uppercase tracking-wide text-gold">Featured</span>}
                    <p className="text-muted-foreground text-xs truncate">{artist.specialty} · {artist.studioName}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between mt-3">
                  <span className="text-emerald-400 text-xs">Available for bookings</span>
                  <span className="text-muted-foreground text-xs">₹{artist.hourly_rate}/hr</span>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Past Bookings */}
        {pastBookings.length > 0 && (
          <div>
            <h2 className="font-heading text-lg font-semibold text-foreground mb-4">Past Bookings</h2>
            <div className="space-y-3">
              {pastBookings.slice(0, 5).map(booking => (
                <div key={booking.id} className="bg-card rounded-lg border border-border p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-foreground text-sm font-medium truncate">{bookingBrief(booking)}</p>
                    <p className="text-muted-foreground text-xs">{booking.starts_at ? formatBookingDate(new Date(booking.starts_at)) : "Date unavailable"} · {booking.design_requests?.placement || "Placement not specified"}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {booking.status === "completed" && user && (
                      <ReviewDialog bookingId={booking.id} artistId={booking.artist_id} customerId={user.id} />
                    )}
                    <span className={`px-2.5 py-1 rounded-full text-xs ${booking.status === "completed" ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>{booking.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CustomerDashboard;
