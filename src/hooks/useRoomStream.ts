"use client";

import { useCallback, useEffect, useRef } from "react";
import { getSavedParticipantId, getSavedToken, useAuctionStore } from "@/store/useAuctionStore";
import type { AuctionRoomState } from "@/lib/types";

export function useRoomStream(code: string) {
  const upper = code.toUpperCase();
  const setRoom = useAuctionStore((s) => s.setRoom);
  const setSession = useAuctionStore((s) => s.setSession);
  const setConnected = useAuctionStore((s) => s.setConnected);
  const setError = useAuctionStore((s) => s.setError);
  const sourceRef = useRef<EventSource | null>(null);
  const reconnectTimer = useRef<NodeJS.Timeout | null>(null);

  const fetchSnapshot = useCallback(async () => {
    try {
      const token = getSavedToken(upper);
      const savedPid = getSavedParticipantId(upper);
      const headers: HeadersInit = token ? { "x-participant-token": token } : {};
      const res = await fetch(`/api/rooms/${upper}`, { headers, cache: "no-store" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Room not found.");
        return;
      }
      const data = await res.json();
      if (data.ok && data.room) {
        setRoom(data.room as AuctionRoomState);
        setSession(data.participantId || savedPid, token);
        setError(null);
      }
    } catch {
      setError("Network error connecting to auction server.");
    }
  }, [upper, setRoom, setSession, setError]);

  const connect = useCallback(() => {
    if (typeof window === "undefined") return;
    if (sourceRef.current) {
      sourceRef.current.close();
      sourceRef.current = null;
    }

    const token = getSavedToken(upper);
    const qs = token ? `?token=${encodeURIComponent(token)}` : "";
    const es = new EventSource(`/api/rooms/${upper}/stream${qs}`);
    sourceRef.current = es;

    es.onopen = () => {
      setConnected(true);
      setError(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("aa:stream-open", { detail: { code: upper } }));
      }
    };

    es.onmessage = (event) => {
      try {
        const nextRoom = JSON.parse(event.data) as AuctionRoomState;
        setRoom(nextRoom);
        setConnected(true);
      } catch {
        // ignore malformed frame
      }
    };

    es.addEventListener("voice", (event) => {
      try {
        const signal = JSON.parse((event as MessageEvent).data);
        window.dispatchEvent(new CustomEvent("aa:voice-signal", { detail: signal }));
      } catch {
        // ignore malformed signal
      }
    });

    es.onerror = () => {
      setConnected(false);
      es.close();
      sourceRef.current = null;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      reconnectTimer.current = setTimeout(() => {
        fetchSnapshot();
        connect();
      }, 2000);
    };
  }, [upper, fetchSnapshot, setConnected, setRoom, setError]);

  useEffect(() => {
    fetchSnapshot();
    connect();

    // Periodic heartbeat for Section 22 automatic disconnection detection
    const hb = setInterval(() => {
      const token = useAuctionStore.getState().token || getSavedToken(upper);
      if (!token) return;
      fetch(`/api/rooms/${upper}/heartbeat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-participant-token": token,
        },
        body: JSON.stringify({ status: "alive" }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (d?.ok && d.room) {
            setConnected(true);
          }
        })
        .catch(() => setConnected(false));
    }, 3000);

    // Immediately notify server when player closes tab / leaves app so game pauses right away!
    const sendLeaveBeacon = () => {
      const token = useAuctionStore.getState().token || getSavedToken(upper);
      if (!token) return;
      try {
        const url = `/api/rooms/${upper}/leave`;
        const payload = JSON.stringify({ token });
        if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
          navigator.sendBeacon(url, new Blob([payload], { type: "application/json" }));
        } else {
          fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
            keepalive: true,
          }).catch(() => {});
        }
      } catch {
        // ignore unload errors
      }
    };

    window.addEventListener("pagehide", sendLeaveBeacon);
    window.addEventListener("beforeunload", sendLeaveBeacon);

    return () => {
      clearInterval(hb);
      window.removeEventListener("pagehide", sendLeaveBeacon);
      window.removeEventListener("beforeunload", sendLeaveBeacon);
      if (sourceRef.current) {
        sourceRef.current.close();
        sourceRef.current = null;
      }
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    };
  }, [fetchSnapshot, connect, upper, setConnected]);

  const sendAction = useCallback(
    async <T = unknown>(endpoint: string, body: Record<string, unknown> = {}): Promise<{ ok: boolean; data?: T; error?: string; status: number }> => {
      const token = useAuctionStore.getState().token || getSavedToken(upper);
      const headers: HeadersInit = {
        "Content-Type": "application/json",
        ...(token ? { "x-participant-token": token } : {}),
      };
      try {
        const res = await fetch(`/api/rooms/${upper}/${endpoint}`, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (data.room) {
          setRoom(data.room as AuctionRoomState);
        }
        return { ok: res.ok && data.ok !== false, data, error: data.error, status: res.status };
      } catch {
        return { ok: false, error: "Connection lost. Retrying...", status: 0 };
      }
    },
    [upper, setRoom]
  );

  return { sendAction, refetch: fetchSnapshot, reconnect: connect };
}
