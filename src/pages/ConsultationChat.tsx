import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Send, Check, CheckCheck, AlertCircle, Loader2, WifiOff, Flag, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Navbar } from "@/components/layout/Navbar";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { enqueueMessage, subscribeQueue, removeFromQueue, type QueuedMessage } from "@/lib/offlineQueue";
import ReportDialog from "@/components/safety/ReportDialog";
import type { Database } from "@/integrations/supabase/types";

type ConversationRow = Database["public"]["Tables"]["conversations"]["Row"];
type ConversationWithBrief = ConversationRow & { design_requests: Pick<Database["public"]["Tables"]["design_requests"]["Row"], "brief"> | null };

type DeliveryStatus = "queued" | "sending" | "sent" | "read" | "failed";

interface Message {
  id: string;
  sender_id: string | null;
  body: string | null;
  created_at: string;
  read_at?: string | null;
  _status?: DeliveryStatus;
  _tempId?: string;
}

const ConsultationChat = () => {
  const { consultationId: conversationId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversation, setConversation] = useState<ConversationWithBrief | null>(null);
  const [otherParty, setOtherParty] = useState<{ name: string }>({ name: "User" });
  const [blockedByMe, setBlockedByMe] = useState(false);
  const [blockedByPeer, setBlockedByPeer] = useState(false);
  const isBlocked = blockedByMe || blockedByPeer;
  const [blockLoading, setBlockLoading] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [queueCount, setQueueCount] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  useEffect(() => {
    if (!user || !conversationId) return;
    let cancelled = false;
    const fetchData = async () => {
      setLoading(true);
      const { data: row, error: conversationError } = await supabase
        .from("conversations")
        .select("id, customer_id, artist_id, design_request_id, created_at, design_requests(brief)")
        .eq("id", conversationId)
        .maybeSingle();
      if (cancelled) return;
      if (conversationError || !row) {
        toast.error("Conversation not found or access denied");
        navigate("/chats");
        return;
      }
      setConversation(row);

      const { data: peerData, error: peerError } = await supabase.rpc("conversation_peer", {
        p_conversation_id: conversationId,
      });
      const peer = Array.isArray(peerData) ? peerData[0] : peerData;
      if (!peerError && peer) {
        setOtherParty({ name: peer.peer_name || "User" });
      }
      const { data: blockedState } = await supabase.rpc("get_conversation_block_state", {
        p_conversation_id: conversationId,
      });
      const blockRow = Array.isArray(blockedState) ? blockedState[0] : blockedState;
      setBlockedByMe(blockRow?.blocked_by_me === true);
      setBlockedByPeer(blockRow?.blocked_by_peer === true);

      const { data: rows, error: messagesError } = await supabase
        .from("messages")
        .select("id, conversation_id, sender_id, body, created_at, read_at")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });
      if (cancelled) return;
      if (messagesError) toast.error("Could not load messages");
      setMessages((rows ?? []).map(message => ({
        ...message,
        _status: message.sender_id === user.id ? (message.read_at ? "read" : "sent") : "sent",
      })));
      setLoading(false);
    };
    void fetchData();
    return () => { cancelled = true; };
  }, [user, conversationId, navigate]);

  useEffect(() => {
    if (!conversationId || !user) return;
    const unsub = subscribeQueue((queue: QueuedMessage[]) => {
      const mine = queue.filter(message => message.conversationId === conversationId);
      setQueueCount(mine.length);
      setMessages(prev => {
        const withoutQueued = prev.filter(message => message._status !== "queued");
        const queuedMessages: Message[] = mine.map(message => ({
          id: message.tempId,
          _tempId: message.tempId,
          sender_id: message.senderId,
          body: message.message,
          created_at: new Date(message.createdAt).toISOString(),
          _status: "queued",
        }));
        return [...withoutQueued, ...queuedMessages].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        );
      });
    });

    const onSent = (event: Event) => {
      const detail = (event as CustomEvent<{ tempId: string; message: Message }>).detail;
      if (!detail) return;
      setMessages(prev => {
        const filtered = prev.filter(message => message._tempId !== detail.tempId);
        if (filtered.some(message => message.id === detail.message.id)) return filtered;
        return [...filtered, { ...detail.message, _status: "sent" as DeliveryStatus }].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        );
      });
      void supabase.functions.invoke("notify-new-message", {
        body: { conversationId, preview: detail.message.body || "" },
      });
    };
    window.addEventListener("queue:sent", onSent);
    return () => { unsub(); window.removeEventListener("queue:sent", onSent); };
  }, [conversationId, user]);

  useEffect(() => {
    if (!conversationId || !user) return;
    const channel = supabase
      .channel(`conversation-${conversationId}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "messages",
        filter: `conversation_id=eq.${conversationId}`,
      }, payload => {
        const incoming = payload.new as Message;
        setMessages(prev => prev.some(message => message.id === incoming.id)
          ? prev
          : [...prev, { ...incoming, _status: "sent" }]);
      })
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "messages",
        filter: `conversation_id=eq.${conversationId}`,
      }, payload => {
        const updated = payload.new as Message;
        setMessages(prev => prev.map(message => message.id === updated.id
          ? { ...message, read_at: updated.read_at, _status: message.sender_id === user.id ? (updated.read_at ? "read" : "sent") : message._status }
          : message));
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [conversationId, user]);

  useEffect(() => {
    if (!user || !conversationId || loading) return;
    const markRead = async () => {
      if (document.visibilityState !== "visible") return;
      await supabase.from("messages")
        .update({ read_at: new Date().toISOString() })
        .eq("conversation_id", conversationId)
        .neq("sender_id", user.id)
        .is("read_at", null);
    };
    void markRead();
    const onVisibility = () => { void markRead(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [user, conversationId, loading, messages.length]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const toggleBlock = async () => {
    if (!conversationId || (blockedByPeer && !blockedByMe)) return;
    setBlockLoading(true);
    const { data, error } = await supabase.rpc("toggle_conversation_peer_block", {
      p_conversation_id: conversationId,
    });
    if (error) {
      setBlockLoading(false);
      toast.error(error.message || "Could not update block");
      return;
    }
    const { data: state } = await supabase.rpc("get_conversation_block_state", {
      p_conversation_id: conversationId,
    });
    const row = Array.isArray(state) ? state[0] : state;
    setBlockedByMe(row?.blocked_by_me === true);
    setBlockedByPeer(row?.blocked_by_peer === true);
    setBlockLoading(false);
    toast.success(data ? "User blocked" : "Your block was removed");
  };

  const handleSend = () => {
    const text = input.trim();
    if (!text || text.length > 4000 || !user || !conversationId || isBlocked) return;
    const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    enqueueMessage({ tempId, conversationId, senderId: user.id, message: text });
    setInput("");
  };

  const cancelQueued = (tempId: string) => {
    removeFromQueue(tempId);
    toast.info("Removed from queue");
  };

  const StatusIcon = ({ status }: { status?: DeliveryStatus }) => {
    if (status === "queued") return <WifiOff className="w-3 h-3 text-amber-400" />;
    if (status === "sending") return <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />;
    if (status === "failed") return <AlertCircle className="w-3 h-3 text-red-400" />;
    if (status === "read") return <CheckCheck className="w-3 h-3 text-sky-400" />;
    if (status === "sent") return <CheckCheck className="w-3 h-3 text-muted-foreground" />;
    return <Check className="w-3 h-3 text-muted-foreground" />;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <Navbar />
        <div className="flex-1 pt-20 pb-4 px-4 max-w-3xl mx-auto w-full flex flex-col">
          <div className="flex items-center gap-3 mb-4 pt-2"><Skeleton className="w-5 h-5" /><Skeleton className="w-9 h-9 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-3 w-40" /></div></div>
          <div className="flex-1 space-y-3">{[60, 40, 70, 50].map((width, index) => <div key={index} className={`flex ${index % 2 ? "justify-end" : "justify-start"}`}><Skeleton className="h-12 rounded-lg" style={{ width: `${width}%` }} /></div>)}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Navbar />
      <div className="flex-1 pt-20 pb-4 px-4 max-w-3xl mx-auto w-full flex flex-col">
        <div className="flex items-center gap-3 mb-4 pt-2">
          <button onClick={() => navigate(-1)} className="text-muted-foreground hover:text-foreground"><ArrowLeft className="w-5 h-5" /></button>
          <div className="w-9 h-9 rounded-full bg-gold/10 flex items-center justify-center text-gold font-semibold">{otherParty.name.slice(0, 1).toUpperCase()}</div>
          <div className="flex-1"><p className="text-foreground text-sm font-medium">{otherParty.name}</p><p className="text-muted-foreground text-xs">Design conversation</p></div>
          <button onClick={() => void toggleBlock()} title={blockedByPeer && !blockedByMe ? "This user has blocked you" : blockedByMe ? "Unblock user" : "Block user"} disabled={blockLoading || (blockedByPeer && !blockedByMe)} className={`p-1.5 ${isBlocked ? "text-destructive" : "text-muted-foreground hover:text-destructive"}`}><Ban className="w-4 h-4" /></button>
          {!online && <div className="flex items-center gap-1.5 text-xs text-amber-400 bg-amber-400/10 border border-amber-400/30 px-2 py-1 rounded-md"><WifiOff className="w-3 h-3" /> Offline</div>}
          {online && queueCount > 0 && <div className="text-xs text-amber-400 bg-amber-400/10 border border-amber-400/30 px-2 py-1 rounded-md">Sending {queueCount}…</div>}
        </div>

        {reportMessageId && <ReportDialog open={reportOpen} onOpenChange={(open) => { setReportOpen(open); if (!open) setReportMessageId(null); }} contentType="message" contentId={reportMessageId} label="message" />}

        {blockedByMe && <div className="mb-4 text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded-lg px-3 py-2">You blocked this user. Unblock to send messages again.</div>}{blockedByPeer && !blockedByMe && <div className="mb-4 text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded-lg px-3 py-2">This user has blocked you. Messaging is unavailable.</div>}

        {conversation?.design_requests?.brief && (
          <div className="bg-gold/5 border border-gold/20 rounded-lg p-3 mb-4">
            <p className="text-xs text-gold font-medium mb-1">Design Brief</p>
            <p className="text-sm text-foreground">{conversation.design_requests.brief}</p>
          </div>
        )}

        <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-3 mb-4">
          {messages.map(message => {
            const mine = message.sender_id === user?.id;
            return (
              <div key={message.id} className={`flex items-end gap-1 ${mine ? "justify-end" : "justify-start"}`}>
                <button
                  type="button"
                  onClick={() => message._status === "queued" && message._tempId && cancelQueued(message._tempId)}
                  className={`max-w-[75%] text-left rounded-lg px-4 py-2.5 text-sm transition-opacity ${mine ? "bg-gold/20 text-foreground border border-gold/20" : "bg-card text-foreground border border-border"} ${message._status === "queued" || message._status === "sending" ? "opacity-70" : ""} ${message._status === "failed" ? "border-red-400/40 cursor-pointer" : ""}`}
                >
                  {message.body && <p className="whitespace-pre-wrap break-words">{message.body}</p>}
                  <div className="flex items-center justify-end gap-1 mt-1">
                    <p className="text-[10px] text-muted-foreground">{new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
                    {mine && <StatusIcon status={message._status} />}
                  </div>
                  {message._status === "queued" && <p className="text-[10px] text-amber-400 mt-1">Will send when reconnected — tap to cancel</p>}
                </button>
                {message._status !== "queued" && message._status !== "sending" && message._status !== "failed" && message.sender_id !== user?.id && (
                  <button
                    type="button"
                    aria-label="Report this message"
                    title="Report this message"
                    onClick={() => { setReportMessageId(message.id); setReportOpen(true); }}
                    className="p-1.5 text-muted-foreground hover:text-destructive"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            maxLength={4000}
            onChange={event => setInput(event.target.value)}
            onKeyDown={event => event.key === "Enter" && !isBlocked && handleSend()}
            disabled={isBlocked}
            placeholder={isBlocked ? "Unblock this user to send messages" : online ? "Type your message..." : "Offline — messages will queue"}
            className="flex-1 h-12 px-4 rounded-lg bg-card border border-border text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-gold placeholder:text-muted-foreground disabled:opacity-60"
          />
          <Button variant="gold" size="icon" className="h-12 w-12" onClick={handleSend} disabled={isBlocked || !input.trim()}>
            <Send className="w-5 h-5" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ConsultationChat;
