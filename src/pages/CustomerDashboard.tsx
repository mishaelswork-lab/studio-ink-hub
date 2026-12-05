import { QuotesLoader } from "@/components/QuotesLoader";
import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarDays, Clock, MapPin, Search, Star, Bell, LogOut, Compass, Heart, MessageSquare, Crown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Navbar } from "@/components/layout/Navbar";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { ReviewDialog } from "@/components/ReviewDialog";
import { MembershipBanner } from "@/components/MembershipBanner";
import { useMembership } from "@/hooks/useMembership";
import { usePublicArtists } from "@/hooks/usePublicArtists";
import { toast } from "sonner";
import { ArtistOgBadge } from "@/components/artist/ArtistOgBadge";

type BookingView = {
  id: string;
  artist_id: string;
  starts_at: string;
  status: string;
  cover_charge_paid: boolean;
  artists: { name: string; studio_name: string | null; specialty: string | null } | null;
  design_requests: { brief: string; placement: string | null } | null;
};

type ConversationView = {
  id: string;
  artist_id: string;
  created_at: string;
  last_message_at: string | null;
  artists: { name: string; studio_name: string | null } | null;
};

const CustomerDashboard = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [bookings, setBookings] = useState<BookingView[]>([]);
  const [conversations, setConversations] = useState<ConversationView[]>([]);
  const [reviewedBookingIds, setReviewedBookingIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [notifiedBookings, setNotifiedBookings] = useState<Set<string>>(new Set());
  const { isMember, chatsRemaining } = useMembership();
  const { data: publicArtists = [] } = usePublicArtists();

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const fetchData = async () => {
      setLoading(true);
      const [bookingsRes, conversationsRes, reviewsRes] = await Promise.all([
        supabase
          .from("bookings")
          .select("*, artists(name, studio_name, specialty), design_requests(brief, placement)")
          .eq("customer_id", user.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("conversations")
          .select("id, artist_id, created_at, last_message_at, artists(name, studio_name)")
          .eq("customer_id", user.id)
          .order("last_message_at", { ascending: false })
          .limit(5),
        supabase.from("reviews").select("booking_id").eq("customer_id", user.id),
      ]);

      if (cancelled) return;
      if (bookingsRes.error) toast.error("Could not load your bookings");
      if (conversationsRes.error) toast.error("Could not load your chats");
      setBookings((bookingsRes.data ?? []) as unknown as BookingView[]);
      setConversations((conversationsRes.data ?? []) as unknown as ConversationView[]);
      setReviewedBookingIds(new Set((reviewsRes.data ?? []).map(review => review.booking_id)));
      setLoading(false);
    };
    void fetchData();
    return () => { cancelled = true; };
  }, [user]);

  const sendPushNotification = useCallback((title: string, body: string) => {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body, icon: "/placeholder.svg" });
    }
  }, []);

  const checkReminders = useCallback(() => {
    const now = new Date();
    const active = bookings.filter(b => ["confirmed", "pending"].includes(b.status));
    active.forEach(booking => {
      const bookingDate = new Date(booking.starts_at);
      if (Number.isNaN(bookingDate.getTime())) return;
      const diffMins = (bookingDate.getTime() - now.getTime()) / 60000;
      const brief = booking.design_requests?.brief || "Tattoo";
      const reminders = [
        { mins: 60, key: `${booking.id}-60`, msg: "1 hour left!", desc: `${brief} appointment coming up!` },
        { mins: 30, key: `${booking.id}-30`, msg: "30 minutes left!", desc: `${brief} — get ready!` },
        { mins: 15, key: `${booking.id}-15`, msg: "15 minutes left!", desc: `${brief} — head to the studio!` },
      ];
      reminders.forEach(({ mins, key, msg, desc }) => {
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

  const activeBookings = bookings.filter(b => ["confirmed", "pending", "held", "awaiting_payment"].includes(b.status));
  const pastBookings = bookings.filter(b => ["completed", "cancelled", "expired"].includes(b.status));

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
              {isMember && <span className="text-xs bg-gold/10 text-gold px-2 py-0.5 rounded-full font-medium flex items-center gap-1"><Crown className="w-3 h-3" /> Lifetime Member</span>}
            </div>
            <p className="text-muted-foreground text-sm mt-1">Your art journey continues here</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => { void signOut(); navigate("/"); }} className="text-muted-foreground gap-1">
            <LogOut className="w-4 h-4" /> Sign Out
          </Button>
        </div>

        {!isMember && (
          <div className="mb-6">
            <MembershipBanner chatsRemaining={chatsRemaining} showChatTrigger />
          </div>
        )}

        {activeBookings.length > 0 && (
          <div className="mb-8">
            <div className="flex items-center gap-2 mb-4">
              <Bell className="w-4 h-4 text-gold animate-pulse" />
              <h2 className="font-heading text-lg font-semibold text-foreground">Active Bookings</h2>
            </div>
            <div className="space-y-4">
              {activeBookings.map(booking => {
                const startsAt = new Date(booking.starts_at);
                const isToday = !Number.isNaN(startsAt.getTime()) && new Date().toDateString() === startsAt.toDateString();
                const artist = booking.artists;
                const publicArtist = publicArtists.find(item => item.id === booking.artist_id);
                return (
                  <div key={booking.id} className={`bg-card rounded-xl border p-5 ${isToday ? "border-gold shadow-[0_0_20px_-5px_hsl(var(--gold)/0.3)]" : "border-border"}`}>
                    {isToday && (
                      <div className="flex items-center gap-1.5 mb-3">
                        <span className="w-2 h-2 rounded-full bg-gold animate-pulse" />
                        <span className="text-gold text-xs font-medium uppercase tracking-wider">Today's Appointment</span>
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                      {publicArtist?.avatar && <img src={publicArtist.avatar} alt={artist?.name || "Artist"} className="w-14 h-14 rounded-full object-cover border-2 border-gold/30 flex-shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <h3 className="text-foreground font-medium text-lg">{booking.design_requests?.brief || "Tattoo appointment"}</h3>
                        <p className="text-muted-foreground text-sm">{artist?.name || "Artist"}{artist?.studio_name ? ` · ${artist.studio_name}` : ""}</p>
                        <div className="flex flex-wrap gap-3 mt-2 text-sm text-muted-foreground">
                          <span className="flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" /> {Number.isNaN(startsAt.getTime()) ? "Date pending" : startsAt.toLocaleDateString()}</span>
                          <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {Number.isNaN(startsAt.getTime()) ? "Time pending" : startsAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
                          {booking.design_requests?.placement && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {booking.design_requests.placement}</span>}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <span className={`px-3 py-1 rounded-full text-xs font-medium ${booking.status === "confirmed" ? "bg-emerald-500/10 text-emerald-400" : "bg-gold/10 text-gold"}`}>{booking.status.replaceAll("_", " ")}</span>
                        {booking.cover_charge_paid && <span className="text-xs text-emerald-400">Cover charge paid</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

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

        {conversations.length > 0 && (
          <div className="mb-8">
            <div className="flex items-center gap-2 mb-4">
              <MessageSquare className="w-4 h-4 text-gold" />
              <h2 className="font-heading text-lg font-semibold text-foreground">Recent Chats</h2>
            </div>
            <div className="space-y-3">
              {conversations.map(conversation => (
                <Link key={conversation.id} to="/chats" className="bg-card rounded-lg border border-border p-4 flex items-center justify-between hover:border-gold/30 transition-colors">
                  <div>
                    <p className="text-foreground text-sm font-medium">{conversation.artists?.name || "Artist conversation"}</p>
                    <p className="text-muted-foreground text-xs mt-0.5">{new Date(conversation.last_message_at || conversation.created_at).toLocaleDateString()}</p>
                  </div>
                  <span className="text-gold text-xs">Open chats</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-heading text-lg font-semibold text-foreground">Popular Artists</h2>
            <Link to="/studios" className="text-gold text-sm hover:underline">View all</Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {publicArtists.slice(0, 3).map(artist => (
              <Link key={artist.id} to={`/artist/${artist.id}`} className="bg-card rounded-lg border border-border p-4 hover:border-gold/30 transition-all group">
                <div className="flex items-center gap-3">
                  <img src={artist.avatar || "/placeholder.svg"} alt={artist.name} loading="lazy" className="w-12 h-12 rounded-full object-cover border border-gold/30" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0"><p className="text-foreground font-medium truncate">{artist.name}</p><ArtistOgBadge compact rank={artist.og_state_rank} /></div>
                    <p className="text-muted-foreground text-xs truncate">{artist.specialty} · {artist.studioName}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between mt-3">
                  <div className="flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 fill-gold text-gold" />
                    <span className="text-foreground text-sm">{artist.reviewCount ? artist.rating.toFixed(1) : "New"}</span>
                  </div>
                  {artist.hourly_rate && <span className="text-muted-foreground text-xs">₹{artist.hourly_rate}/hr</span>}
                </div>
              </Link>
            ))}
          </div>
        </div>

        {pastBookings.length > 0 && (
          <div>
            <h2 className="font-heading text-lg font-semibold text-foreground mb-4">Past Bookings</h2>
            <div className="space-y-3">
              {pastBookings.slice(0, 5).map(booking => (
                <div key={booking.id} className="bg-card rounded-lg border border-border p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-foreground text-sm font-medium truncate">{booking.design_requests?.brief || "Tattoo appointment"}</p>
                    <p className="text-muted-foreground text-xs">{new Date(booking.starts_at).toLocaleDateString()} · {booking.design_requests?.placement || "Placement not specified"}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {booking.status === "completed" && user && !reviewedBookingIds.has(booking.id) && (
                      <ReviewDialog
                        bookingId={booking.id}
                        artistId={booking.artist_id}
                        customerId={user.id}
                        onDone={() => setReviewedBookingIds(prev => new Set(prev).add(booking.id))}
                      />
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
