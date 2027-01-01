"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Volume2,
  VolumeX,
} from "lucide-react";
import { cn } from "@/lib/format";
import { getSavedToken } from "@/store/useAuctionStore";
import type { AuctionRoomState, VoiceSignalPayload } from "@/lib/types";

const QUICK_EMOJIS = ["🔥", "💰", "🏏", "👏", "😮", "😂", "🔨", "🏆"];

interface ChatVoicePanelProps {
  room: AuctionRoomState;
  participantId: string | null;
  defaultOpen?: boolean;
}

export function ChatVoicePanel({
  room,
  participantId,
  defaultOpen = true,
}: ChatVoicePanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [activeSubTab, setActiveSubTab] = useState<"chat" | "voice">("chat");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [unread, setUnread] = useState(0);
  const [showEmojis, setShowEmojis] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef<number>((room.chatMessages || []).length);

  // Voice state
  const [micOn, setMicOn] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<"disconnected" | "connecting" | "connected" | "denied">("disconnected");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [personalMutedIds, setPersonalMutedIds] = useState<string[]>([]);
  const [speakingIds, setSpeakingIds] = useState<string[]>([]);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const analyserIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const isHost = Boolean(participantId && participantId === room.hostParticipantId);
  const voiceState = room.voiceState || {
    enabledForRoom: true,
    allMutedByHost: false,
    hostMutedParticipantIds: [],
    micEnabledParticipantIds: [],
  };

  const amHostMuted = Boolean(
    participantId &&
      !isHost &&
      (voiceState.allMutedByHost ||
        voiceState.hostMutedParticipantIds.includes(participantId) ||
        !voiceState.enabledForRoom)
  );

  const messages = useMemo(() => room.chatMessages || [], [room.chatMessages]);

  // Track unread badge when collapsed
  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      const diff = messages.length - prevCountRef.current;
      if (!open || activeSubTab !== "chat") {
        setUnread((u) => u + diff);
      }
      prevCountRef.current = messages.length;
    }
  }, [messages.length, open, activeSubTab]);

  // Smart auto-scroll unless reading older messages
  useEffect(() => {
    if (autoScroll && scrollRef.current && open && activeSubTab === "chat") {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, autoScroll, open, activeSubTab]);

  const authHeaders = useCallback((): HeadersInit => {
    const token = getSavedToken(room.code);
    return {
      "Content-Type": "application/json",
      ...(token ? { "x-participant-token": token } : {}),
    };
  }, [room.code]);

  const postVoiceSignal = useCallback(
    async (
      toParticipantId: string,
      signalType: VoiceSignalPayload["type"],
      data?: unknown
    ) => {
      try {
        await fetch(`/api/rooms/${room.code}/voice`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({ kind: "signal", toParticipantId, signalType, data }),
        });
      } catch {
        // ignore transient signaling drop
      }
    },
    [room.code, authHeaders]
  );

  const stopLocalMic = useCallback(async () => {
    if (analyserIntervalRef.current) {
      clearInterval(analyserIntervalRef.current);
      analyserIntervalRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    audioElsRef.current.forEach((el) => {
      el.pause();
      el.srcObject = null;
      el.remove();
    });
    audioElsRef.current.clear();
    setMicOn(false);
    setSpeakingIds((prev) => prev.filter((id) => id !== participantId));
    setVoiceStatus("disconnected");

    try {
      await fetch(`/api/rooms/${room.code}/voice`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ kind: "mic_status", enabled: false }),
      });
    } catch {
      // ignore
    }
  }, [room.code, authHeaders, participantId]);

  // Immediately enforce host mute / room voice disable (cannot be bypassed by refresh!)
  useEffect(() => {
    if (amHostMuted && micOn) {
      stopLocalMic();
      setVoiceError(
        !voiceState.enabledForRoom
          ? "Voice chat has been disabled by the Auctioneer."
          : "You were muted by the Auctioneer."
      );
    }
  }, [amHostMuted, micOn, stopLocalMic, voiceState.enabledForRoom]);

  // Release mic resources on unmount
  useEffect(() => {
    const peers = peersRef.current;
    const audios = audioElsRef.current;
    return () => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      peers.forEach((pc) => pc.close());
      audios.forEach((el) => el.remove());
      if (analyserIntervalRef.current) clearInterval(analyserIntervalRef.current);
    };
  }, []);

  // Update personal & speaker mute states on active remote audio elements
  useEffect(() => {
    audioElsRef.current.forEach((el, remoteId) => {
      el.muted = speakerMuted || personalMutedIds.includes(remoteId);
    });
  }, [speakerMuted, personalMutedIds]);

  const ensurePeerConnection = useCallback(
    (remoteId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(remoteId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          postVoiceSignal(remoteId, "ice", e.candidate.toJSON());
        }
      };

      pc.ontrack = (e) => {
        const [stream] = e.streams;
        if (!stream) return;
        let el = audioElsRef.current.get(remoteId);
        if (!el) {
          el = document.createElement("audio");
          el.autoplay = true;
          el.setAttribute("playsinline", "true");
          el.style.display = "none";
          document.body.appendChild(el);
          audioElsRef.current.set(remoteId, el);
        }
        el.srcObject = stream;
        el.muted = speakerMuted || personalMutedIds.includes(remoteId);
      };

      peersRef.current.set(remoteId, pc);
      return pc;
    },
    [postVoiceSignal, speakerMuted, personalMutedIds]
  );

  // Listen for incoming WebRTC signaling events relayed via room SSE
  useEffect(() => {
    const handler = async (ev: Event) => {
      const signal = (ev as CustomEvent<VoiceSignalPayload>).detail;
      if (!signal || !participantId || signal.fromParticipantId === participantId) return;

      try {
        if (signal.type === "join_voice" && localStreamRef.current && !amHostMuted) {
          const pc = ensurePeerConnection(signal.fromParticipantId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          postVoiceSignal(signal.fromParticipantId, "offer", offer);
        } else if (signal.type === "offer") {
          const pc = ensurePeerConnection(signal.fromParticipantId);
          await pc.setRemoteDescription(new RTCSessionDescription(signal.data as RTCSessionDescriptionInit));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          postVoiceSignal(signal.fromParticipantId, "answer", answer);
        } else if (signal.type === "answer") {
          const pc = peersRef.current.get(signal.fromParticipantId);
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.data as RTCSessionDescriptionInit));
          }
        } else if (signal.type === "ice") {
          const pc = peersRef.current.get(signal.fromParticipantId);
          if (pc && signal.data) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.data as RTCIceCandidateInit));
          }
        } else if (signal.type === "leave_voice") {
          const pc = peersRef.current.get(signal.fromParticipantId);
          if (pc) {
            pc.close();
            peersRef.current.delete(signal.fromParticipantId);
          }
          const el = audioElsRef.current.get(signal.fromParticipantId);
          if (el) {
            el.remove();
            audioElsRef.current.delete(signal.fromParticipantId);
          }
        }
      } catch {
        // ignore negotiation race
      }
    };
    window.addEventListener("aa:voice-signal", handler);
    return () => window.removeEventListener("aa:voice-signal", handler);
  }, [participantId, amHostMuted, ensurePeerConnection, postVoiceSignal]);

  const toggleMic = async () => {
    if (micOn) {
      await stopLocalMic();
      postVoiceSignal("*", "leave_voice");
      return;
    }
    if (amHostMuted) {
      setVoiceError(
        !voiceState.enabledForRoom
          ? "Voice chat is disabled by the Auctioneer."
          : "You are muted by the Auctioneer and cannot enable your microphone."
      );
      return;
    }
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setVoiceStatus("denied");
      setVoiceError("Microphone requires HTTPS (open the https:// link on your phone/laptop).");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setVoiceStatus("denied");
      setVoiceError("Microphone access is not supported by this browser.");
      return;
    }

    setVoiceStatus("connecting");
    setVoiceError(null);
    let stream: MediaStream;
    try {
      // Request permission IMMEDIATELY inside the user click gesture
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch (err) {
      setVoiceStatus("denied");
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setVoiceError("Microphone permission denied. Click the lock/site icon in your address bar and set Microphone to Allow.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setVoiceError("No microphone device found on this computer/phone.");
      } else if (name === "NotReadableError" || name === "TrackStartError") {
        setVoiceError("Microphone is busy in another app. Close other calls/tabs and retry.");
      } else {
        setVoiceError(err instanceof Error ? `Mic error: ${err.message}` : "Could not access microphone.");
      }
      return;
    }

    try {
      localStreamRef.current = stream;

      // Isolate Web Audio level detector so it can never break mic activation
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === "suspended") {
            ctx.resume().catch(() => {});
          }
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const buf = new Uint8Array(analyser.frequencyBinCount);
          analyserIntervalRef.current = setInterval(() => {
            analyser.getByteFrequencyData(buf);
            const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
            const talking = avg > 24;
            setSpeakingIds((prev) => {
              if (!participantId) return prev;
              const has = prev.includes(participantId);
              if (talking && !has) return [...prev, participantId];
              if (!talking && has) return prev.filter((id) => id !== participantId);
              return prev;
            });
          }, 180);
        }
      } catch {
        // Non-fatal: voice audio still streams without level meter
      }

      const res = await fetch(`/api/rooms/${room.code}/voice`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ kind: "mic_status", enabled: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        stream.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
        setVoiceStatus("disconnected");
        setVoiceError(data.error || "Voice access rejected by server.");
        return;
      }

      setMicOn(true);
      setVoiceStatus("connected");
      postVoiceSignal("*", "join_voice");
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      setVoiceStatus("disconnected");
      setVoiceError(err instanceof Error ? err.message : "Failed to initialize voice chat.");
    }
  };

  const handleModerate = async (
    action:
      | "mute_participant"
      | "unmute_participant"
      | "mute_all"
      | "unmute_all"
      | "disable_room_voice"
      | "enable_room_voice",
    targetParticipantId?: string
  ) => {
    try {
      await fetch(`/api/rooms/${room.code}/voice`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ kind: "moderate", action, targetParticipantId }),
      });
    } catch {
      // ignore
    }
  };

  const togglePersonalMute = (targetId: string) => {
    setPersonalMutedIds((prev) =>
      prev.includes(targetId) ? prev.filter((id) => id !== targetId) : [...prev, targetId]
    );
  };

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending || !participantId) return;
    setSending(true);
    setDraft("");
    setShowEmojis(false);
    try {
      await fetch(`/api/rooms/${room.code}/chat`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ text }),
      });
      setAutoScroll(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="stadium-panel rounded-2xl overflow-hidden">
      {/* Header with visible one-click Mic button */}
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[#101827]">
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            if (!open) setUnread(0);
          }}
          className="flex-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#C6F432] cursor-pointer text-left"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Room chat</span>
          {unread > 0 && (
            <span className="rounded-full bg-rose-500 text-white text-[10px] font-black px-1.5">
              {unread}
            </span>
          )}
          {open ? <ChevronUp className="w-3.5 h-3.5 text-slate-400 ml-auto" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400 ml-auto" />}
        </button>
        <button
          type="button"
          onClick={toggleMic}
          title={micOn ? "Mute microphone" : "Enable microphone"}
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold border cursor-pointer shrink-0",
            micOn
              ? "bg-[#C6F432] border-[#C6F432] text-[#080C17]"
              : "bg-white/[0.06] border-white/15 text-slate-200 hover:border-[#C6F432]/50"
          )}
        >
          {micOn ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
          <span>{micOn ? "On" : "Mic"}</span>
        </button>
      </div>

      {open && (
        <div className="p-3 space-y-2.5 border-t border-slate-800">
          {/* Sub-tabs */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setActiveSubTab("chat");
                setUnread(0);
              }}
              className={cn(
                "rounded-lg py-1.5 text-[11px] font-bold cursor-pointer",
                activeSubTab === "chat"
                  ? "bg-amber-400 text-slate-950"
                  : "bg-slate-900 text-slate-400"
              )}
            >
              Chat ({messages.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab("voice")}
              className={cn(
                "rounded-lg py-1.5 text-[11px] font-bold cursor-pointer",
                activeSubTab === "voice"
                  ? "bg-emerald-400 text-slate-950"
                  : "bg-slate-900 text-slate-400"
              )}
            >
              Voice ({room.participants.length})
            </button>
          </div>

          {/* CHAT TAB */}
          {activeSubTab === "chat" && (
            <div className="space-y-2">
              <div
                ref={scrollRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
                  setAutoScroll(atBottom);
                }}
                className="max-h-56 overflow-y-auto space-y-1.5 pr-1"
              >
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      "rounded-lg px-2.5 py-1.5 text-[11px] leading-snug",
                      m.isSystem
                        ? "bg-slate-950/70 border border-slate-800/70 text-slate-400 italic text-center text-[10px]"
                        : m.senderId === participantId
                        ? "bg-amber-400/15 border border-amber-400/30 text-slate-100"
                        : "bg-slate-900/90 border border-slate-800 text-slate-200"
                    )}
                  >
                    {!m.isSystem && (
                      <div className="flex items-center justify-between gap-2 mb-0.5 text-[10px]">
                        <span className="font-bold text-amber-300">
                          {m.senderName}
                          {m.teamCode ? ` · ${m.teamCode}` : m.senderRole === "auctioneer" ? " · Auctioneer" : ""}
                        </span>
                        <span className="text-slate-500">
                          {new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                    )}
                    <div>{m.text}</div>
                  </div>
                ))}
              </div>

              {showEmojis && (
                <div className="flex flex-wrap gap-1 bg-slate-950 border border-slate-800 rounded-lg p-1.5">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setDraft((d) => d + em)}
                      className="text-base px-1 hover:bg-slate-800 rounded cursor-pointer"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={sendChat} className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowEmojis((s) => !s)}
                  aria-label="Emoji picker"
                  className="rounded-lg bg-slate-800 hover:bg-slate-700 px-2 text-sm cursor-pointer"
                >
                  😊
                </button>
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={!participantId}
                  placeholder={participantId ? "Message room…" : "Join room to chat"}
                  className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={!participantId || sending || !draft.trim()}
                  aria-label="Send message"
                  className="rounded-lg bg-amber-400 disabled:opacity-40 text-slate-950 px-2.5 py-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* VOICE TAB */}
          {activeSubTab === "voice" && (
            <div className="space-y-2.5">
              {/* Mic & Speaker Toolbar */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold border cursor-pointer",
                    micOn
                      ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                      : amHostMuted
                      ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                      : "bg-slate-800 border-slate-700 text-slate-200"
                  )}
                >
                  {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                  <span>
                    {micOn
                      ? "Mic On"
                      : voiceStatus === "connecting"
                      ? "Connecting…"
                      : amHostMuted
                      ? "Host Muted"
                      : "Enable Mic"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSpeakerMuted((s) => !s)}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold border cursor-pointer",
                    speakerMuted
                      ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                      : "bg-slate-800 border-slate-700 text-slate-200"
                  )}
                >
                  {speakerMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{speakerMuted ? "Audio Off" : "Audio On"}</span>
                </button>
              </div>

              {voiceError && (
                <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1.5 text-[10px] text-rose-200 flex items-start gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{voiceError}</span>
                </div>
              )}

              {/* Auctioneer Moderation Controls */}
              {isHost && (
                <div className="rounded-xl bg-amber-400/10 border border-amber-400/30 p-2 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Auctioneer Voice Moderation
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleModerate(voiceState.allMutedByHost ? "unmute_all" : "mute_all")}
                      className="rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[10px] font-bold text-white cursor-pointer"
                    >
                      {voiceState.allMutedByHost ? "Unmute All" : "Mute All"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleModerate(
                          voiceState.enabledForRoom ? "disable_room_voice" : "enable_room_voice"
                        )
                      }
                      className="rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[10px] font-bold text-rose-200 cursor-pointer"
                    >
                      {voiceState.enabledForRoom ? "Disable Room Voice" : "Enable Room Voice"}
                    </button>
                  </div>
                </div>
              )}

              {/* Participant List with Personal Mute & Host Mute */}
              <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {room.participants.map((p) => {
                  const t = p.teamId ? room.teams.find((x) => x.id === p.teamId) : null;
                  const pMicOn = voiceState.micEnabledParticipantIds.includes(p.id);
                  const pHostMuted =
                    voiceState.hostMutedParticipantIds.includes(p.id) ||
                    (voiceState.allMutedByHost && p.id !== room.hostParticipantId);
                  const pLocalMuted = personalMutedIds.includes(p.id);
                  const isSpeaking = speakingIds.includes(p.id);

                  return (
                    <li
                      key={p.id}
                      className={cn(
                        "rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 text-[11px]",
                        isSpeaking
                          ? "bg-emerald-500/15 border-emerald-400"
                          : "bg-slate-900/70 border-slate-800"
                      )}
                    >
                      <div className="min-w-0 leading-tight">
                        <div className="font-bold text-white truncate flex items-center gap-1">
                          <span className={cn("w-1.5 h-1.5 rounded-full", isSpeaking ? "bg-emerald-400 animate-pulse" : pMicOn ? "bg-sky-400" : "bg-slate-600")} />
                          <span className="truncate">{p.name}</span>
                        </div>
                        <div className="text-[9px] text-slate-400">
                          {t ? t.code : p.id === room.hostParticipantId && !room.soloMode ? "Auctioneer" : "Spectator"}
                          {pHostMuted ? " • HOST MUTED" : pMicOn ? " • Mic On" : " • Muted"}
                        </div>
                      </div>

                      {p.id !== participantId && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => togglePersonalMute(p.id)}
                            title={pLocalMuted ? "Unmute locally" : "Mute locally (only for you)"}
                            className={cn(
                              "rounded px-1.5 py-0.5 text-[9px] font-bold border cursor-pointer",
                              pLocalMuted
                                ? "bg-rose-500/20 border-rose-500/40 text-rose-300"
                                : "bg-slate-800 border-slate-700 text-slate-300"
                            )}
                          >
                            {pLocalMuted ? "Unmute" : "Mute"}
                          </button>
                          {isHost && (
                            <button
                              type="button"
                              onClick={() =>
                                handleModerate(
                                  pHostMuted ? "unmute_participant" : "mute_participant",
                                  p.id
                                )
                              }
                              title="Host mute for entire room"
                              className={cn(
                                "rounded px-1.5 py-0.5 text-[9px] font-bold border cursor-pointer",
                                pHostMuted
                                  ? "bg-amber-400 text-slate-950 border-amber-300"
                                  : "bg-slate-900 border-slate-700 text-amber-300"
                              )}
                            >
                              {pHostMuted ? "Host Unmute" : "Host Mute"}
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="text-[9px] text-slate-500">
                WebRTC live peer audio (no recording). Host mute overrides personal settings and persists on refresh.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
