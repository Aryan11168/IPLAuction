"use client";

import { create } from "zustand";
import type { AuctionRoomState, Player } from "@/lib/types";

interface AuctionStoreState {
  room: AuctionRoomState | null;
  participantId: string | null;
  token: string | null;
  connected: boolean;
  error: string | null;
  localPlayersCache: Record<string, Player[]>;
  setRoom: (room: AuctionRoomState | null) => void;
  setSession: (participantId: string | null, token: string | null) => void;
  setConnected: (connected: boolean) => void;
  setError: (error: string | null) => void;
  clear: () => void;
}

export const useAuctionStore = create<AuctionStoreState>((set) => ({
  room: null,
  participantId: null,
  token: null,
  connected: false,
  error: null,
  localPlayersCache: {},
  setRoom: (room) => set({ room }),
  setSession: (participantId, token) => set({ participantId, token }),
  setConnected: (connected) => set({ connected }),
  setError: (error) => set({ error }),
  clear: () => set({ room: null, participantId: null, token: null, connected: false, error: null }),
}));

export function getSavedToken(code: string): string | null {
  if (typeof window === "undefined") return null;
  const upper = code.toUpperCase();
  return (
    sessionStorage.getItem(`aa_token_${upper}`) ||
    localStorage.getItem(`aa_token_${upper}`) ||
    null
  );
}

export function saveToken(code: string, token: string, participantId?: string) {
  if (typeof window === "undefined") return;
  const upper = code.toUpperCase();
  sessionStorage.setItem(`aa_token_${upper}`, token);
  localStorage.setItem(`aa_token_${upper}`, token);
  if (participantId) {
    sessionStorage.setItem(`aa_pid_${upper}`, participantId);
    localStorage.setItem(`aa_pid_${upper}`, participantId);
  }
}

export function getSavedParticipantId(code: string): string | null {
  if (typeof window === "undefined") return null;
  const upper = code.toUpperCase();
  return (
    sessionStorage.getItem(`aa_pid_${upper}`) ||
    localStorage.getItem(`aa_pid_${upper}`) ||
    null
  );
}
