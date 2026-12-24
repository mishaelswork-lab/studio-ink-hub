import { QuotesLoader } from "@/components/QuotesLoader";
import { useParams, Link, useNavigate } from "react-router-dom";
import { validateBookingInput, isVerifiedPayment, toKolkataInterval, getBookingIdempotencyKey, clearBookingIdempotencyKey, readCachedBookingOrder, cacheBookingOrder, clearCachedBookingOrder } from "@/lib/bookingFlow";
import { ArrowLeft } from "lucide-react";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Navbar } from "@/components/layout/Navbar";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useMembership } from "@/hooks/useMembership";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";

declare global {
  interface Window {
    Razorpay: any;
  }
}

const BookingPage = () => {
  const { artistId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isMember } = useMembership();
  const { settings } = usePlatformSettings();
  const [dbArtist, setDbArtist] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [waiverAccepted, setWaiverAccepted] = useState(false);
  const [form, setForm] = useState({
    serviceType: "Tattoo", date: "", time: "", durationHours: 2, style: "", placement: "", size: "Medium", description: "",
  });

  useEffect(() => {
    if (!artistId) { setLoading(false); return; }
    const fetchArtist = async () => {
      const { data, error } = await (supabase as any).from("artists")
        .select("id,name,specialty,studio_name,hourly_rate,available,status")
        .eq("id", artistId).eq("status", "active").eq("available", true).maybeSingle();
      if (error) toast.error("Could not load this artist. Please try again.");
      setDbArtist(data);
      setLoading(false);
    };
    fetchArtist();
  }, [artistId]);

  const artist = dbArtist;

  if (loading) {
    return <QuotesLoader fullScreen />;
  }

  if (!artist) {
    return <div className="min-h-screen bg-background flex items-center justify-center"><p className="text-muted-foreground">Artist not found.</p></div>;
  }

  const artistName = artist.name;
  const artistRate = artist.hourly_rate;
  const artistStudio = artist.studio_name;
  const artistDbId = dbArtist?.id;

  const baseCover = Number(settings.pricing.cover_charge ?? 49);
  const memberDiscountPercent = Number(settings.pricing.member_cover_charge_discount_percent ?? 10);
  const coverCharge = isMember
    ? Math.round(baseCover * (100 - memberDiscountPercent)) / 100
    : baseCover;

  const sendPushNotification = (title: string, body: string) => {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body, icon: "/placeholder.svg" });
    }
  };

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (window.Razorpay) { resolve(true); return; }
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      toast.error("Please sign in to book an appointment");
      navigate("/login");
      return;
    }

    if (!artistDbId) {
      toast.success("Booking request sent!", { description: "The artist will confirm your appointment shortly." });
      sendPushNotification("🎨 Booking Confirmed!", `Great choice! Your session with ${artistName} is booked.`);
      navigate("/");
      return;
    }

    if (!waiverAccepted) {
      toast.error("Please accept the booking consent to continue");
      return;
    }

    const invalid = validateBookingInput({ date: form.date, time: form.time, style: form.style, placement: form.placement, description: form.description });
    if (invalid) { toast.error(invalid); return; }

    setPaying(true);
    let checkoutOpened = false;

    try {
      const appointment = toKolkataInterval(form.date, form.time, form.durationHours);
      if (!appointment) throw new Error("Please choose a valid appointment date, time and duration.");
      const { startsAt, endsAt } = appointment;

      // Record the exact booking-consent version before creating a hold.
      const { error: consentError } = await supabase.from("consent_records").insert({
        user_id: user.id, purpose: "booking_waiver", granted: true,
        policy_version: "terms-21-2026-12", user_agent: navigator.userAgent.slice(0, 300),
      });
      if (consentError) throw new Error("We couldn't record your booking consent. Please try again.");

      // The database owns booking creation, availability checks, blocks and slot locking.
      const fingerprint = JSON.stringify({ artistDbId, ...form });
      const idempotencyKey = getBookingIdempotencyKey(fingerprint);
      const { data: holdRows, error: holdError } = await (supabase as any).rpc("create_booking_hold", {
        p_artist_id: artistDbId,
        p_starts_at: startsAt,
        p_ends_at: endsAt,
        p_service_type: form.serviceType,
        p_brief: `Style: ${form.style.trim()}\n\n${form.description.trim()}`,
        p_placement: form.placement.trim(),
        p_size_description: form.size,
        p_idempotency_key: idempotencyKey,
      });
      if (holdError) throw holdError;
      const hold = Array.isArray(holdRows) ? holdRows[0] : holdRows;
      if (!hold?.booking_id || hold.booking_status !== "held" || !hold.hold_expires_at) {
        throw new Error("The appointment hold could not be confirmed. Please choose the slot again.");
      }

      let order = readCachedBookingOrder(hold.booking_id, hold.hold_expires_at);
      if (!order) {
        const orderRes = await supabase.functions.invoke("create-razorpay-order", {
          body: { payment_type: "cover_charge", booking_id: hold.booking_id },
        });
        if (orderRes.error || orderRes.data?.error || !orderRes.data?.order_id) {
          const orderError = String(orderRes.data?.error || orderRes.error?.message || "");
          if (orderError.toLowerCase().includes("hold expired")) {
            clearBookingIdempotencyKey(fingerprint);
            clearCachedBookingOrder(hold.booking_id);
          }
          toast.error(orderError || "Payment could not be started. Your 15-minute appointment hold is temporary; please retry shortly.");
          return;
        }
        order = {
          order_id: orderRes.data.order_id,
          key_id: orderRes.data.key_id,
          amount: Number(orderRes.data.amount),
          currency: orderRes.data.currency,
        };
        if (!order.key_id || !Number.isSafeInteger(order.amount) || order.amount <= 0 || order.currency !== "INR") {
          throw new Error("Payment order details were invalid. Please contact support before retrying.");
        }
        cacheBookingOrder(hold.booking_id, order);
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || typeof window.Razorpay !== "function") {
        toast.error("Failed to load payment gateway. Please check your connection and try again.");
        return;
      }

      const options = {
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: "Tart",
        description: `Cover Charge - ${artistName}`,
        order_id: order.order_id,
        handler: async (response: any) => {
          setPaying(true);
          try {
            const verifyRes = await supabase.functions.invoke("verify-razorpay-payment", {
              body: {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            });
            if (!isVerifiedPayment(verifyRes)) {
              toast.error("We couldn't confirm your payment yet. If money was taken, it will be checked and your booking updated.");
              return;
            }
            clearBookingIdempotencyKey(fingerprint);
            clearCachedBookingOrder(hold.booking_id);
            toast.success("Payment successful! Booking confirmed.", { description: "The artist will review your appointment." });
            sendPushNotification("🎨 Booking Confirmed!", `Excellent choice! Your session with ${artistName} is confirmed. You're going to love it!`);
            navigate("/dashboard");
          } catch {
            toast.error("We couldn't confirm your payment yet. Please check your dashboard shortly.");
          } finally {
            setPaying(false);
          }
        },
        prefill: { email: user.email },
        theme: { color: "#c9a96e" },
        modal: { ondismiss: () => { setPaying(false); toast.info("Payment cancelled. Your booking is saved as unpaid."); } },
      };

      let rzp: any;
      try {
        rzp = new window.Razorpay(options);
      } catch {
        toast.error("Failed to open payment gateway. Please try again.");
        return;
      }
      rzp.on?.("payment.failed", (res: any) => {
        toast.error(res?.error?.description || "Payment failed. Please try again.");
      });
      rzp.open();
      checkoutOpened = true;
    } catch (error: any) {
      toast.error(error.message || "Booking failed");
    } finally {
      if (!checkoutOpened) setPaying(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="pt-20 pb-24 px-4 max-w-2xl mx-auto">
        <Link to={`/artist/${artist.id}`} className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground text-sm mb-8 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to {artistName}
        </Link>

        <div className="bg-card rounded-lg border border-border p-6 md:p-8">
          <h1 className="font-heading text-2xl font-bold text-foreground mb-1">Book Appointment</h1>
          <p className="text-muted-foreground text-sm mb-6">with {artistName} · {artistStudio}</p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">Service</label>
              <div className="grid grid-cols-2 gap-2">
                {["Tattoo", "Piercing"].map(s => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setForm(p => ({ ...p, serviceType: s }))}
                    className={`h-10 rounded-md border text-sm transition-colors ${form.serviceType === s ? "bg-gold text-background border-gold" : "bg-secondary border-border text-foreground hover:border-gold/40"}`}
                  >{s}</button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">Date</label>
                <input type="date" required value={form.date} onChange={e => setForm(p => ({...p, date: e.target.value}))} className="w-full h-10 px-3 rounded-md bg-secondary border border-border text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-gold" />
              </div>
              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">Time</label>
                <select required value={form.time} onChange={e => setForm(p => ({...p, time: e.target.value}))} className="w-full h-10 px-3 rounded-md bg-secondary border border-border text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-gold">
                  <option value="">Select time</option>
                  {["10:00 AM","11:00 AM","12:00 PM","1:00 PM","2:00 PM","3:00 PM","4:00 PM","5:00 PM"].map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">Appointment duration</label>
              <select value={form.durationHours} onChange={e => setForm(p => ({ ...p, durationHours: Number(e.target.value) }))} className="w-full h-10 px-3 rounded-md bg-secondary border border-border text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-gold">
                {[1,2,3,4,5,6,7,8].map(hours => <option key={hours} value={hours}>{hours} {hours === 1 ? "hour" : "hours"}</option>)}
              </select>
            </div>

            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">{form.serviceType === "Piercing" ? "Piercing type" : "Art Style"}</label>
              <input type="text" required placeholder={form.serviceType === "Piercing" ? "e.g. Helix, Septum, Nostril..." : "e.g. Japanese Dragon, Mandala..."} value={form.style} onChange={e => setForm(p => ({...p, style: e.target.value}))} className="w-full h-10 px-3 rounded-md bg-secondary border border-border text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-gold placeholder:text-muted-foreground" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">Placement</label>
                <input type="text" required placeholder="e.g. Forearm, Back..." value={form.placement} onChange={e => setForm(p => ({...p, placement: e.target.value}))} className="w-full h-10 px-3 rounded-md bg-secondary border border-border text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-gold placeholder:text-muted-foreground" />
              </div>
              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">Size</label>
                <select value={form.size} onChange={e => setForm(p => ({...p, size: e.target.value}))} className="w-full h-10 px-3 rounded-md bg-secondary border border-border text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-gold">
                  {["Small","Medium","Large","Extra Large"].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">Description</label>
              <textarea required rows={3} placeholder="Describe your idea in detail..." value={form.description} onChange={e => setForm(p => ({...p, description: e.target.value}))} className="w-full px-3 py-2 rounded-md bg-secondary border border-border text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-gold placeholder:text-muted-foreground resize-none" />
            </div>

            <div className="bg-secondary/50 rounded-md p-4 border border-border">
              <div className="flex justify-between text-sm mb-1">
                <span className="text-muted-foreground">Cover Charge</span>
                <span className="text-foreground font-medium">₹{baseCover.toFixed(2)}</span>
              </div>
              {isMember && (
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gold">Member Discount ({memberDiscountPercent}%)</span>
                  <span className="text-gold font-medium">-₹{(baseCover - coverCharge).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm mb-1">
                <span className="text-muted-foreground font-semibold">Cover charge due</span>
                <span className="text-foreground font-bold">₹{coverCharge.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm mt-2 pt-2 border-t border-border">
                <span className="text-muted-foreground">Artist Rate</span>
                <span className="text-foreground">₹{artistRate}/hr</span>
              </div>
              <p className="text-muted-foreground text-xs mt-2">Estimated artist fee for {form.durationHours} hours: ₹{(Number(artistRate || 0) * form.durationHours).toLocaleString("en-IN")}. Final price is agreed with the artist. The cover charge is collected separately.</p>
            </div>

            <label className="flex items-start gap-3 text-xs text-muted-foreground cursor-pointer">
              <input type="checkbox" required checked={waiverAccepted} onChange={e => setWaiverAccepted(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]" />
              <span>
                I'm 18+, I accept the risks of this service, and I release and indemnify Tart from all liability as set out in the{" "}
                <Link to="/terms#booking-consent" target="_blank" className="text-gold underline">Booking Consent</Link>.
              </span>
            </label>

            <Button type="submit" variant="gold" size="lg" className="w-full" disabled={paying || !waiverAccepted}>
              {paying ? "Processing..." : `Pay ₹${coverCharge} & Book`}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default BookingPage;
