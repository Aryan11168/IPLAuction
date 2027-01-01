import fs from "fs";
import path from "path";
import crypto from "crypto";
import { EventEmitter } from "events";
import { FRANCHISES, formatINR, generateRoomCode } from "@/lib/format";
import {
  buildAuctionQueue,
  canTeamBidOnPlayer,
  createBaseRules,
  getAvailableIncrementSteps,
  getSelectedTeamIds,
  validateAuctionRules,
} from "@/lib/auction/rules";
import {
  BidDecisionEngine,
  StrategyManager,
  estimateFairPlayerValue,
  resolveAIStrategy,
} from "@/lib/ai";
import { getPlayerMapForRules, getPoolForRules } from "@/lib/data/players";
import type {
  AIDecisionLogEntry,
  AIDifficulty,
  AIPersonality,
  AISquadSnapshot,
  AIStrategyConfig,
  AuctionEventLog,
  AuctionRoomState,
  AuctionRules,
  BidRecord,
  ChatMessage,
  LotResult,
  Player,
  TeamAssignmentType,
  TeamState,
  VoiceSignalPayload,
} from "@/lib/types";

const DATA_DIR = path.join(process.cwd(), ".data");
const STORE_FILE = path.join(DATA_DIR, "auction-arena-store.json");

interface GlobalStore {
  rooms: Map<string, AuctionRoomState>;
  tokens: Map<string, { roomCode: string; participantId: string }>;
  locks: Map<string, Promise<unknown>>;
  botTimers: Map<string, NodeJS.Timeout>;
  deadlineTimers: Map<string, NodeJS.Timeout>;
  advanceTimers: Map<string, NodeJS.Timeout>;
  emitter: EventEmitter;
  loaded: boolean;
}

const globalForAuction = globalThis as unknown as { __auctionArenaStore?: GlobalStore };

function getGlobal(): GlobalStore {
  if (!globalForAuction.__auctionArenaStore) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForAuction.__auctionArenaStore = {
      rooms: new Map(),
      tokens: new Map(),
      locks: new Map(),
      botTimers: new Map(),
      deadlineTimers: new Map(),
      advanceTimers: new Map(),
      emitter,
      loaded: false,
    };
  }
  const store = globalForAuction.__auctionArenaStore;
  if (!store.loaded) {
    store.loaded = true;
    loadFromDisk(store);
    // Lightweight background disconnect / 20s device-release sweep
    const sweepTimer = setInterval(() => {
      const now = Date.now();
      for (const room of store.rooms.values()) {
        if (room.soloMode || (room.status !== "running" && room.status !== "paused")) continue;
        try {
          sweepDisconnectedParticipantsLocked(room, now);
        } catch {
          // ignore transient sweep error
        }
      }
    }, 3000);
    if (typeof (sweepTimer as unknown as { unref?: () => void }).unref === "function") {
      (sweepTimer as unknown as { unref: () => void }).unref();
    }
  }
  return store;
}

function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function getBackendMode(): "local" | "supabase" {
  return isSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? "supabase"
    : "local";
}

function loadFromDisk(store: GlobalStore) {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STORE_FILE, "utf-8"));
      if (Array.isArray(raw.rooms)) {
        for (const r of raw.rooms as AuctionRoomState[]) {
          store.rooms.set(r.code.toUpperCase(), r);
        }
      }
      if (raw.tokens && typeof raw.tokens === "object") {
        for (const [k, v] of Object.entries(raw.tokens)) {
          store.tokens.set(k, v as { roomCode: string; participantId: string });
        }
      }
    }
  } catch {
    // Start fresh if store file is unreadable
  }
}

let saveTimer: NodeJS.Timeout | null = null;
function scheduleSave(store: GlobalStore) {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const payload = {
        rooms: Array.from(store.rooms.values()).slice(-50), // keep latest 50 rooms
        tokens: Object.fromEntries(Array.from(store.tokens.entries()).slice(-500)),
      };
      fs.writeFileSync(STORE_FILE, JSON.stringify(payload));
    } catch {
      // Ignore ephemeral filesystem errors (e.g., serverless read-only FS)
    }
  }, 150);
}

export function subscribeToRoom(code: string, cb: (state: AuctionRoomState) => void): () => void {
  const store = getGlobal();
  const key = `room:${code.toUpperCase()}`;
  store.emitter.on(key, cb);
  return () => store.emitter.off(key, cb);
}

export function subscribeToVoiceSignals(
  code: string,
  cb: (signal: VoiceSignalPayload) => void
): () => void {
  const store = getGlobal();
  const key = `voice:${code.toUpperCase()}`;
  store.emitter.on(key, cb);
  return () => store.emitter.off(key, cb);
}

export function relayVoiceSignal(code: string, signal: VoiceSignalPayload) {
  const store = getGlobal();
  store.emitter.emit(`voice:${code.toUpperCase()}`, signal);
}

function emitRoom(room: AuctionRoomState) {
  const store = getGlobal();
  room.updatedAt = Date.now();
  room.stateVersion += 1;
  scheduleSave(store);
  store.emitter.emit(`room:${room.code.toUpperCase()}`, room);
}

function addEvent(
  room: AuctionRoomState,
  type: AuctionEventLog["type"],
  actor: string,
  message: string,
  meta?: Record<string, unknown>
) {
  room.events.unshift({
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    type,
    actor,
    message,
    meta,
  });
  if (room.events.length > 180) {
    room.events.length = 180;
  }
  // Mirror key auction events into room chat as system messages
  const mirrorTypes = new Set<AuctionEventLog["type"]>([
    "participant_joined",
    "participant_disconnected",
    "participant_reconnected",
    "auction_started",
    "player_sold",
    "player_unsold",
    "auction_paused",
    "auction_resumed",
    "auction_completed",
  ]);
  if (mirrorTypes.has(type)) {
    if (!room.chatMessages) room.chatMessages = [];
    room.chatMessages.push({
      id: crypto.randomUUID(),
      senderId: "system",
      senderName: "Auction System",
      senderRole: "system",
      teamCode: null,
      teamName: null,
      text: message,
      timestamp: Date.now(),
      isSystem: true,
    });
    if (room.chatMessages.length > 300) {
      room.chatMessages = room.chatMessages.slice(-300);
    }
  }
}

async function withRoomLock<T>(code: string, fn: () => Promise<T> | T): Promise<T> {
  const store = getGlobal();
  const key = code.toUpperCase();
  const prev = store.locks.get(key) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((res) => {
    release = res;
  });
  store.locks.set(key, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

function clearRoomTimers(code: string) {
  const store = getGlobal();
  const k = code.toUpperCase();
  for (const map of [store.botTimers, store.deadlineTimers, store.advanceTimers]) {
    const t = map.get(k);
    if (t) {
      clearTimeout(t);
      map.delete(k);
    }
  }
}

function buildInitialTeams(rules: AuctionRules): TeamState[] {
  const selectedIds = getSelectedTeamIds(rules);
  const selectedFranchises = selectedIds
    .map((id) => FRANCHISES.find((f) => f.id === id))
    .filter((f): f is NonNullable<typeof f> => Boolean(f));

  return selectedFranchises.map((f) => {
    const purse =
      rules.allowCustomTeamPurses && rules.customTeamPurses[f.id]
        ? Math.max(rules.minBasePrice * rules.minSquadSize, Math.round(rules.customTeamPurses[f.id]))
        : rules.startingPurse;
    const cfg = rules.teamAssignments?.[f.id];
    const hasExplicitAssignment = Boolean(cfg);
    const controller: TeamAssignmentType = cfg?.controller ?? "ai";
    const allowHumanTakeover = hasExplicitAssignment
      ? (cfg?.allowHumanTakeover ?? false)
      : true; // Legacy/default rooms without explicit teamAssignments allow claiming lobby seats
    const personality: AIPersonality =
      cfg?.aiPersonality ?? rules.aiStrategies?.[f.id]?.personality ?? f.defaultPersonality;
    const difficulty: AIDifficulty =
      cfg?.aiDifficulty ?? rules.aiStrategies?.[f.id]?.difficulty ?? rules.aiDifficulty;
    const aiStrategy = resolveAIStrategy(
      personality,
      { ...(rules.aiStrategies?.[f.id] || {}), ...(cfg?.aiStrategy || {}), difficulty },
      difficulty
    );
    const isBot = controller === "ai";
    const allowMultiple = Boolean(cfg?.allowMultipleHumans ?? rules.allowMultipleHumansPerTeam);
    const maxHumans = allowMultiple ? Math.max(1, Math.min(10, cfg?.maxHumans ?? 2)) : 1;

    return {
      id: f.id,
      code: f.code,
      name: (cfg?.customName?.trim() || f.name).slice(0, 48),
      shortName: f.shortName,
      city: f.city,
      primaryColor: f.primaryColor,
      secondaryColor: f.secondaryColor,
      accentColor: f.accentColor,
      startingPurse: purse,
      remainingPurse: purse,
      spentPurse: 0,
      isBot,
      controlMode: controller,
      configuredController: controller,
      maxHumans,
      allowMultipleHumans: allowMultiple,
      allowAiTakeover: cfg?.allowAiTakeover ?? true,
      allowHumanTakeover,
      tempAiDifficulty: null,
      reservedForParticipantId: null,
      aiPersonality: personality,
      aiStrategy,
      aiLostTargetRoles: [],
      aiBargainSavings: 0,
      managerIds: [],
      rosterPlayerIds: [],
      rosterPurchases: {},
      watchlistPlayerIds: [],
      totalBidsPlaced: 0,
      passedCurrentLot: false,
    };
  });
}

function createToken(roomCode: string, participantId: string): string {
  const store = getGlobal();
  const token = crypto.randomBytes(16).toString("hex");
  store.tokens.set(token, { roomCode: roomCode.toUpperCase(), participantId });
  scheduleSave(store);
  return token;
}

export function resolveToken(token: string | null | undefined, roomCode: string): string | null {
  if (!token) return null;
  const store = getGlobal();
  const info = store.tokens.get(token);
  if (!info || info.roomCode !== roomCode.toUpperCase()) return null;
  return info.participantId;
}

export function listSavedRooms(): Array<{
  code: string;
  name: string;
  mode: string;
  status: string;
  participants: number;
  soldCount: number;
  updatedAt: number;
}> {
  const store = getGlobal();
  return Array.from(store.rooms.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 12)
    .map((r) => ({
      code: r.code,
      name: r.name,
      mode: r.rules.mode,
      status: r.status,
      participants: r.participants.length,
      soldCount: r.results.filter((x) => x.status === "sold").length,
      updatedAt: r.updatedAt,
    }));
}

export function getRoom(code: string): AuctionRoomState | null {
  const store = getGlobal();
  return store.rooms.get(code.toUpperCase()) || null;
}

/**
 * Sanitizes watchlist visibility so each participant only sees their own team's watchlist.
 */
export function sanitizeRoomForParticipant(
  room: AuctionRoomState,
  participantId: string | null
): AuctionRoomState {
  const viewer = participantId
    ? room.participants.find((p) => p.id === participantId)
    : null;
  const viewerTeamId = viewer?.teamId || null;
  const isAuctioneer = Boolean(participantId && participantId === room.hostParticipantId);

  return {
    ...room,
    // Keep internal AI Director reasoning & maxBids strictly hidden from rival human players
    aiDecisionLogs: isAuctioneer ? room.aiDecisionLogs || [] : [],
    aiSnapshots: isAuctioneer ? room.aiSnapshots || {} : {},
    teams: room.teams.map((t) => ({
      ...t,
      watchlistPlayerIds: t.id === viewerTeamId ? t.watchlistPlayerIds : [],
      aiLostTargetRoles: isAuctioneer ? t.aiLostTargetRoles : undefined,
      aiBargainSavings: isAuctioneer ? t.aiBargainSavings : undefined,
    })),
  };
}

export async function createRoom(params: {
  name?: string;
  hostName?: string;
  rules?: Partial<AuctionRules>;
  quickSolo?: boolean;
  hostTeamId?: string;
}): Promise<{ room: AuctionRoomState; participantId: string; token: string }> {
  const store = getGlobal();
  let code = generateRoomCode();
  while (store.rooms.has(code)) code = generateRoomCode();

  const base = createBaseRules(params.rules?.mode || "legends");
  const rules: AuctionRules = {
    ...base,
    ...params.rules,
    customTeamPurses: params.rules?.customTeamPurses || base.customTeamPurses,
    basePriceOverrides: params.rules?.basePriceOverrides || base.basePriceOverrides,
    ratingOverrides: params.rules?.ratingOverrides || base.ratingOverrides,
    excludedPlayerIds: params.rules?.excludedPlayerIds || [],
    customPlayers: params.rules?.customPlayers || [],
    customIncrements:
      params.rules?.customIncrements && params.rules.customIncrements.length > 0
        ? params.rules.customIncrements
        : base.customIncrements,
    tieredIncrements:
      params.rules?.tieredIncrements && params.rules.tieredIncrements.length > 0
        ? params.rules.tieredIncrements
        : base.tieredIncrements,
  };

  const selectedIds = getSelectedTeamIds(rules);
  rules.teamCount = selectedIds.length;
  rules.selectedTeamIds = selectedIds;

  const pool = getPoolForRules(rules);
  const issues = validateAuctionRules(rules, pool.length, selectedIds.length);
  const errors = issues.filter((i) => i.severity === "error");
  if (errors.length > 0) {
    throw new Error(errors.map((e) => e.message).join(" "));
  }

  const hostId = crypto.randomUUID();
  const hostName = (params.hostName || "Host Manager").trim().slice(0, 40) || "Host Manager";
  const teams = buildInitialTeams(rules);

  const selectedTeam =
    params.hostTeamId && teams.some((t) => t.id === params.hostTeamId)
      ? teams.find((t) => t.id === params.hostTeamId)!
      : teams[0];

  const isSolo = Boolean(params.quickSolo);
  if (isSolo) {
    selectedTeam.isBot = false;
    selectedTeam.controlMode = "human";
    selectedTeam.managerIds = [hostId];
  }

  const room: AuctionRoomState = {
    id: crypto.randomUUID(),
    code,
    name: (
      params.name ||
      (rules.mode === "legends"
        ? "Legends Championship"
        : rules.mode === "current"
        ? "Current Players Arena"
        : rules.mode === "normal"
        ? "Normal IPL Auction"
        : rules.mode === "era-2019"
        ? "IPL 2019+ Auction"
        : rules.mode === "era-2022"
        ? "IPL 2022+ Auction"
        : "IPL 2027 Auction")
    )
      .trim()
      .slice(0, 60),
    hostParticipantId: hostId,
    soloMode: isSolo,
    autoPausedReason: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    status: "lobby",
    rulesLocked: false,
    round: 1,
    rules,
    participants: [
      {
        id: hostId,
        name: hostName,
        role: isSolo ? "host" : "auctioneer",
        teamId: isSolo ? selectedTeam.id : null,
        reservedTeamId: isSolo ? selectedTeam.id : null,
        ready: true,
        connected: true,
        connectionStatus: "connected",
        lastSeenAt: Date.now(),
        disconnectedAt: null,
        reconnectDeadline: null,
        missedSalesCount: 0,
        missedLotIds: [],
      },
    ],
    teams,
    queuePlayerIds: [],
    currentLotCursor: 0,
    unsoldPlayerIds: [],
    activeLot: null,
    results: [],
    allBids: [],
    events: [],
    chatMessages: [
      {
        id: crypto.randomUUID(),
        senderId: "system",
        senderName: "System",
        senderRole: "system",
        teamCode: null,
        teamName: null,
        text: `Room ${code} created. Real-time chat and WebRTC voice are ready!`,
        timestamp: Date.now(),
        isSystem: true,
      },
    ],
    voiceState: {
      enabledForRoom: true,
      allMutedByHost: false,
      hostMutedParticipantIds: [],
      micEnabledParticipantIds: [],
    },
    commentaryText: `Welcome to ${params.name || "Auction Arena"}! Waiting for franchises to lock in.`,
    stateVersion: 1,
    backendMode: getBackendMode(),
  };

  addEvent(
    room,
    "room_created",
    hostName,
    `Room ${code} created with preset "${rules.presetName}" (${
      rules.mode === "legends"
        ? "Legends"
        : rules.mode === "current"
        ? "Current"
        : rules.mode === "normal"
        ? "Normal"
        : rules.mode === "era-2019"
        ? "IPL 2019+"
        : rules.mode === "era-2022"
        ? "IPL 2022+"
        : "IPL 2027"
    }).`
  );

  store.rooms.set(code, room);
  const token = createToken(code, hostId);
  scheduleSave(store);

  if (params.quickSolo) {
    await startAuctionInternal(room);
  } else {
    emitRoom(room);
  }

  return { room, participantId: hostId, token };
}

export async function joinRoom(params: {
  code: string;
  name: string;
  spectator?: boolean;
  existingToken?: string | null;
}): Promise<{ room: AuctionRoomState; participantId: string; token: string }> {
  const code = params.code.toUpperCase();
  return withRoomLock(code, () => {
    const room = getRoom(code);
    if (!room) throw new Error("Room not found. Check the 6-character code.");

    const existingId = resolveToken(params.existingToken, code);
    if (existingId) {
      const existing = room.participants.find((p) => p.id === existingId);
      if (existing) {
        const wasDisconnected =
          existing.connectionStatus === "disconnected" ||
          existing.connectionStatus === "reconnecting" ||
          !existing.connected;
        existing.connected = true;
        existing.connectionStatus = "connected";
        existing.lastSeenAt = Date.now();
        existing.disconnectedAt = null;
        existing.reconnectDeadline = null;
        if (params.name?.trim()) existing.name = params.name.trim().slice(0, 40);

        if (existing.reservedTeamId && !existing.teamId) {
          existing.teamId = existing.reservedTeamId;
        }
        if (wasDisconnected) {
          const team = room.teams.find((t) => t.id === existing.teamId);
          if (team && team.controlMode !== "temp_ai" && team.controlMode !== "host") {
            team.isBot = false;
            team.controlMode = "human";
          }
          addEvent(
            room,
            "participant_reconnected",
            existing.name,
            team
              ? `${existing.name} reconnected and reclaimed ${team.name} (${team.code}).`
              : `${existing.name} reconnected.`
          );
          maybeAutoResumeOnReconnectLocked(room);
        }
        emitRoom(room);
        return { room, participantId: existing.id, token: params.existingToken! };
      }
    }

    const cleanName = (params.name || "Manager").trim().slice(0, 40) || "Manager";
    if (
      (params.existingToken && room.bannedTokens?.includes(params.existingToken)) ||
      room.bannedNames?.some((n) => n.toLowerCase() === cleanName.toLowerCase())
    ) {
      throw new Error("You have been banned from this auction room.");
    }
    const id = crypto.randomUUID();
    room.participants.push({
      id,
      name: cleanName,
      role: params.spectator ? "spectator" : "manager",
      teamId: null,
      reservedTeamId: null,
      ready: Boolean(params.spectator),
      connected: true,
      connectionStatus: "connected",
      lastSeenAt: Date.now(),
      disconnectedAt: null,
      reconnectDeadline: null,
      missedSalesCount: 0,
      missedLotIds: [],
    });
    addEvent(
      room,
      "participant_joined",
      cleanName,
      `${cleanName} joined as ${params.spectator ? "Spectator" : "Manager"}.`
    );
    const token = createToken(code, id);
    emitRoom(room);
    return { room, participantId: id, token };
  });
}

export async function assignTeam(params: {
  code: string;
  actorId: string;
  targetParticipantId?: string;
  teamId: string | null;
}): Promise<AuctionRoomState> {
  const code = params.code.toUpperCase();
  return withRoomLock(code, () => {
    const room = getRoom(code);
    if (!room) throw new Error("Room not found.");

    const actor = room.participants.find((p) => p.id === params.actorId);
    if (!actor) throw new Error("Unauthorized participant.");
    const isHost = actor.id === room.hostParticipantId;
    const targetId = params.targetParticipantId || actor.id;

    if (targetId !== actor.id && !isHost) {
      throw new Error("Only the host can reassign other participants.");
    }

    const target = room.participants.find((p) => p.id === targetId);
    if (!target) throw new Error("Participant not found.");

    // STRICT AUCTIONEER SEPARATION: In multiplayer rooms, the Auctioneer CANNOT take a team slot
    if (
      !room.soloMode &&
      target.id === room.hostParticipantId &&
      params.teamId !== null
    ) {
      throw new Error(
        "The Auctioneer cannot control a team, receive a purse, or place bids. Keep the Auctioneer strictly separate from participating teams."
      );
    }

    // Protect AI-controlled, reserved, and full teams with exact user-friendly messages
    if (params.teamId !== null) {
      const requested = room.teams.find((t) => t.id === params.teamId);
      if (!requested) throw new Error("Team not found.");
      const reservedOwner = requested.reservedForParticipantId
        ? room.participants.find((p) => p.id === requested.reservedForParticipantId)
        : null;
      if (
        reservedOwner &&
        reservedOwner.id !== target.id &&
        (reservedOwner.connectionStatus === "disconnected" || !reservedOwner.connected) &&
        !isHost
      ) {
        throw new Error(
          `${requested.name} is RESERVED for a disconnected participant awaiting reconnection.`
        );
      }
      if (room.status !== "lobby" && !isHost) {
        const isReclaimableSlot =
          !requested.isBot &&
          requested.managerIds.length === 0 &&
          !requested.reservedForParticipantId &&
          (requested.controlMode === "open" || requested.controlMode === "human");
        if (!isReclaimableSlot) {
          throw new Error("Team assignments are locked once the auction has started.");
        }
      }
      if (
        !isHost &&
        (requested.controlMode === "ai" || requested.configuredController === "ai") &&
        !requested.allowHumanTakeover
      ) {
        throw new Error(
          `${requested.name} is controlled by AI. Choose an Open or Human team, or ask the Auctioneer to reassign it.`
        );
      }
      const allowMultiCheck = Boolean(requested.allowMultipleHumans ?? room.rules.allowSharedTeamControl);
      const maxHumansCheck = allowMultiCheck ? Math.max(1, requested.maxHumans ?? 2) : 1;
      if (requested.managerIds.length >= maxHumansCheck && !isHost) {
        throw new Error(
          allowMultiCheck
            ? `${requested.name} already reached its maximum (${maxHumansCheck}) human controllers.`
            : `${requested.name} is already controlled by another manager.`
        );
      }
    } else if (room.status !== "lobby" && !isHost) {
      throw new Error("Team assignments are locked once the auction has started.");
    }

    // Remove from previous team
    if (target.teamId) {
      const prevTeam = room.teams.find((t) => t.id === target.teamId);
      if (prevTeam) {
        prevTeam.managerIds = prevTeam.managerIds.filter((id) => id !== target.id);
        if (prevTeam.reservedForParticipantId === target.id) {
          prevTeam.reservedForParticipantId = prevTeam.managerIds[0] || null;
        }
        if (prevTeam.managerIds.length === 0) {
          const fallbackMode: TeamAssignmentType =
            prevTeam.configuredController === "ai"
              ? "ai"
              : prevTeam.configuredController === "open"
              ? "open"
              : "human";
          prevTeam.isBot = fallbackMode === "ai";
          prevTeam.controlMode = fallbackMode;
        }
      }
      target.teamId = null;
      target.reservedTeamId = null;
    }

    if (params.teamId === null) {
      target.role = target.id === room.hostParticipantId ? (room.soloMode ? "host" : "auctioneer") : "spectator";
      target.ready = true;
      addEvent(room, "team_assigned", actor.name, `${target.name} switched to ${target.role === "auctioneer" ? "Auctioneer" : "Spectator"}.`);
      emitRoom(room);
      return room;
    }

    const team = room.teams.find((t) => t.id === params.teamId);
    if (!team) throw new Error("Team not found.");

    const allowMulti = Boolean(team.allowMultipleHumans ?? room.rules.allowSharedTeamControl);
    const maxHumans = allowMulti ? Math.max(1, team.maxHumans ?? 2) : 1;
    if (team.managerIds.length >= maxHumans && !isHost) {
      throw new Error(
        allowMulti
          ? `${team.name} already reached its maximum (${maxHumans}) human controllers.`
          : `${team.name} is already controlled by another manager.`
      );
    }

    team.managerIds.push(target.id);
    team.isBot = false;
    team.controlMode = "human";
    team.tempAiDifficulty = null;
    team.reservedForParticipantId = target.id;
    target.teamId = team.id;
    target.reservedTeamId = team.id;
    target.role = target.id === room.hostParticipantId ? "host" : "manager";
    target.ready = true;

    addEvent(room, "team_assigned", actor.name, `${target.name} took control of ${team.name} (${team.code}).`);
    // If reclaiming an abandoned/released team during a disconnect pause, auto-resume!
    maybeAutoResumeOnReconnectLocked(room);
    emitRoom(room);
    return room;
  });
}


export async function setParticipantReady(code: string, actorId: string, ready: boolean): Promise<AuctionRoomState> {
  return withRoomLock(code.toUpperCase(), () => {
    const room = getRoom(code);
    if (!room) throw new Error("Room not found.");
    const p = room.participants.find((x) => x.id === actorId);
    if (!p) throw new Error("Participant not found.");
    p.ready = ready;
    p.lastSeenAt = Date.now();
    emitRoom(room);
    return room;
  });
}


export async function kickOrReplaceWithBot(params: {
  code: string;
  actorId: string;
  teamId?: string;
  participantId?: string;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    if (params.actorId !== room.hostParticipantId) {
      throw new Error("Only the host can manage teams and participants.");
    }

    if (params.teamId) {
      const team = room.teams.find((t) => t.id === params.teamId);
      if (!team) throw new Error("Team not found.");
      for (const mid of team.managerIds) {
        const p = room.participants.find((x) => x.id === mid);
        if (p) {
          p.teamId = null;
          if (p.id !== room.hostParticipantId) p.role = "spectator";
        }
      }
      team.managerIds = [];
      team.isBot = true;
      addEvent(room, "team_replaced_by_bot", "Host", `${team.name} switched to AI control (${team.aiPersonality}).`);
      emitRoom(room);
      if (room.status === "running") scheduleBotTurn(room.code);
      return room;
    }

    if (params.participantId && params.participantId !== room.hostParticipantId) {
      const idx = room.participants.findIndex((p) => p.id === params.participantId);
      if (idx >= 0) {
        const [removed] = room.participants.splice(idx, 1);
        if (removed.teamId) {
          const t = room.teams.find((x) => x.id === removed.teamId);
          if (t) {
            t.managerIds = t.managerIds.filter((id) => id !== removed.id);
            if (t.managerIds.length === 0) t.isBot = true;
          }
        }
        addEvent(room, "participant_left", "Host", `${removed.name} was removed from the room.`);
        emitRoom(room);
      }
    }
    return room;
  });
}

export async function updateRules(params: {
  code: string;
  actorId: string;
  rules: AuctionRules;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    if (params.actorId !== room.hostParticipantId) {
      throw new Error("Only the host can modify auction rules.");
    }
    if (room.status === "running") {
      throw new Error("Pause the auction before modifying rules.");
    }

    const selectedIds = getSelectedTeamIds(params.rules);
    params.rules.teamCount = selectedIds.length;
    params.rules.selectedTeamIds = selectedIds;

    const pool = getPoolForRules(params.rules);
    const issues = validateAuctionRules(params.rules, pool.length, selectedIds.length);
    const errors = issues.filter((i) => i.severity === "error");
    if (errors.length > 0) {
      throw new Error(errors.map((e) => e.message).join(" "));
    }

    room.rules = params.rules;
    // Rebuild participating teams in lobby before auction starts (preserves existing participants if still selected)
    if (room.status === "lobby") {
      const nextTeams = buildInitialTeams(params.rules);
      for (const nt of nextTeams) {
        const old = room.teams.find((t) => t.id === nt.id);
        if (old && old.managerIds.length > 0) {
          nt.managerIds = [...old.managerIds];
          nt.isBot = false;
          nt.controlMode = "human";
          nt.reservedForParticipantId = old.reservedForParticipantId;
        }
      }
      // Clear any participant assigned to a franchise that was removed
      const validSet = new Set(nextTeams.map((t) => t.id));
      for (const p of room.participants) {
        if (p.teamId && !validSet.has(p.teamId)) {
          p.teamId = null;
          p.reservedTeamId = null;
          if (p.id !== room.hostParticipantId) p.role = "spectator";
        }
      }
      room.teams = nextTeams;
    }

    addEvent(
      room,
      "rules_updated",
      "Host",
      `Rules updated (${params.rules.presetName}): Purse ${formatINR(params.rules.startingPurse)}, Squad ${params.rules.minSquadSize}-${params.rules.maxSquadSize}, Overseas ${params.rules.overseasLimitEnabled ? params.rules.maxOverseasInSquad : "Off"}.`
    );
    emitRoom(room);
    return room;
  });
}


function presentLot(room: AuctionRoomState, playerId: string) {
  const playersById = getPlayerMapForRules(room.rules);
  const player = playersById.get(playerId);
  if (!player) return false;

  const now = Date.now();
  // Auto-pass teams that cannot even afford base price or are full / overseas-capped
  const autoPassed: string[] = [];
  for (const team of room.teams) {
    team.passedCurrentLot = false;
    const check = canTeamBidOnPlayer(
      team,
      player,
      player.basePrice,
      null,
      [],
      room.rules,
      playersById
    );
    if (!check.eligible) {
      autoPassed.push(team.id);
      team.passedCurrentLot = true;
    }
  }

  room.activeLot = {
    lotIndex: room.results.length + 1,
    playerId: player.id,
    round: room.round,
    phase: "opening",
    basePrice: player.basePrice,
    currentBid: player.basePrice,
    leadingTeamId: null,
    bidVersion: 0,
    startedAt: now,
    deadlineAt: now + room.rules.countdownSeconds * 1000,
    remainingMsOnPause: null,
    passedTeamIds: autoPassed,
    bids: [],
    resultBanner: null,
  };

  const label = player.isIndian ? "Indian" : player.country;
  room.commentaryText = `Lot #${room.activeLot.lotIndex}: ${player.fullName} (${label}, ${player.primaryRole}) enters at ${formatINR(player.basePrice)}.`;
  addEvent(room, "lot_presented", "Auctioneer", room.commentaryText, {
    playerId: player.id,
    basePrice: player.basePrice,
  });

  // If NO team can afford this player, mark unsold immediately
  if (autoPassed.length >= room.teams.length) {
    finalizeCurrentLotLocked(room);
    return true;
  }

  emitRoom(room);
  scheduleDeadlineTimer(room.code);
  scheduleBotTurn(room.code);
  return true;
}

function startAuctionInternal(room: AuctionRoomState) {
  const pool = getPoolForRules(room.rules);
  const issues = validateAuctionRules(room.rules, pool.length, room.teams.length);
  const errors = issues.filter((i) => i.severity === "error");
  if (errors.length > 0) {
    throw new Error(errors.map((e) => e.message).join(" "));
  }

  room.status = "running";
  room.rulesLocked = true;
  room.round = 1;
  room.queuePlayerIds = buildAuctionQueue(pool, room.rules.presentationOrder);
  room.currentLotCursor = 0;
  room.unsoldPlayerIds = [];
  room.results = [];
  room.allBids = [];

  addEvent(
    room,
    "auction_started",
    "Host",
    `Auction started with ${room.queuePlayerIds.length} players in "${room.rules.presentationOrder}" order. Rules are now locked.`
  );

  presentLot(room, room.queuePlayerIds[0]);
}

export function deleteRoom(code: string): boolean {
  const store = getGlobal();
  const key = code.toUpperCase();
  if (!store.rooms.has(key)) return false;
  clearRoomTimers(key);
  store.rooms.delete(key);
  for (const [tok, meta] of store.tokens) {
    if (meta.roomCode === key) store.tokens.delete(tok);
  }
  scheduleSave(store);
  return true;
}

export async function startAuction(
  code: string,
  actorId: string,
  options?: { skipIntro?: boolean }
): Promise<AuctionRoomState> {
  return withRoomLock(code.toUpperCase(), () => {
    const room = getRoom(code);
    if (!room) throw new Error("Room not found.");
    if (actorId !== room.hostParticipantId) throw new Error("Only the host can start the auction.");
    if (room.status !== "lobby") throw new Error("Auction already started.");

    if (options?.skipIntro) {
      room.introEndsAt = null;
      startAuctionInternal(room);
      return room;
    }

    // 30-second Opening Ceremony intro before Lot #1
    const pool = getPoolForRules(room.rules);
    const issues = validateAuctionRules(room.rules, pool.length, room.teams.length);
    const errors = issues.filter((i) => i.severity === "error");
    if (errors.length > 0) {
      throw new Error(errors.map((e) => e.message).join(" "));
    }
    room.status = "intro";
    room.rulesLocked = true;
    room.round = 1;
    room.queuePlayerIds = buildAuctionQueue(pool, room.rules.presentationOrder);
    room.currentLotCursor = 0;
    room.unsoldPlayerIds = [];
    room.results = [];
    room.allBids = [];
    room.introEndsAt = Date.now() + 30_000;
    addEvent(
      room,
      "auction_started",
      "Host",
      `Opening ceremony started (${room.teams.length} teams, ${room.queuePlayerIds.length} players). First player in 30 seconds.`
    );
    emitRoom(room);

    const store = getGlobal();
    const key = room.code.toUpperCase();
    const existing = store.advanceTimers.get(key);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      store.advanceTimers.delete(key);
      withRoomLock(key, () => {
        const r = store.rooms.get(key);
        if (!r || r.status !== "intro") return;
        r.introEndsAt = null;
        r.status = "running";
        presentLot(r, r.queuePlayerIds[0]);
      }).catch(() => {});
    }, 30_000);
    store.advanceTimers.set(key, timer);
    return room;
  });
}

function isAuctionQuotaSatisfied(room: AuctionRoomState): boolean {
  return room.teams.every((t) => t.rosterPlayerIds.length >= room.rules.maxSquadSize);
}

function scheduleDeadlineTimer(code: string) {
  const store = getGlobal();
  const key = code.toUpperCase();
  const existing = store.deadlineTimers.get(key);
  if (existing) clearTimeout(existing);

  const room = store.rooms.get(key);
  if (!room || room.status !== "running" || !room.activeLot) return;
  const activePhase = room.activeLot.phase;
  if (activePhase !== "opening" && activePhase !== "bidding" && activePhase !== "final_call") return;
  const activeDeadline =
    activePhase === "final_call"
      ? room.activeLot.finalCallDeadlineAt
      : room.activeLot.deadlineAt;
  if (!activeDeadline) return;

  const delay = Math.max(80, activeDeadline - Date.now() + 60);
  const expectedVersion = room.activeLot.bidVersion;
  const expectedTimerVer = room.activeLot.timerVersion ?? 0;
  const expectedLot = room.activeLot.lotIndex;

  const timer = setTimeout(() => {
    store.deadlineTimers.delete(key);
    withRoomLock(key, () => {
      const r = store.rooms.get(key);
      if (
        !r ||
        r.status !== "running" ||
        !r.activeLot ||
        r.activeLot.lotIndex !== expectedLot ||
        r.activeLot.bidVersion !== expectedVersion ||
        (r.activeLot.timerVersion ?? 0) !== expectedTimerVer
      ) {
        return;
      }
      const lot = r.activeLot;
      if (lot.phase === "final_call") {
        if (lot.finalCallDeadlineAt && Date.now() >= lot.finalCallDeadlineAt) {
          finalizeCurrentLotLocked(r);
        }
        return;
      }
      if (lot.deadlineAt && Date.now() >= lot.deadlineAt) {
        const fcEnabled = r.rules.finalCallEnabled ?? true;
        const fcSeconds = Math.max(1, r.rules.finalCallSeconds ?? 3);
        if (fcEnabled && (lot.phase === "bidding" || lot.phase === "opening")) {
          // Enter server-authoritative FINAL CALL state!
          lot.phase = "final_call";
          lot.finalCallStartedAt = Date.now();
          lot.finalCallDeadlineAt = Date.now() + fcSeconds * 1000;
          lot.deadlineAt = lot.finalCallDeadlineAt;
          lot.timerVersion = (lot.timerVersion ?? 0) + 1;
          r.commentaryText = lot.leadingTeamId
            ? `FINAL CALL (${fcSeconds}s)! Going once, going twice for ${formatINR(lot.currentBid)}!`
            : `FINAL CALL (${fcSeconds}s)! Last chance to open bidding!`;
          addEvent(r, "commentary", "Auctioneer", r.commentaryText);
          emitRoom(r);
          scheduleDeadlineTimer(r.code);
          scheduleBotTurn(r.code);
          return;
        }
        finalizeCurrentLotLocked(r);
      }
    }).catch(() => {});
  }, delay);

  store.deadlineTimers.set(key, timer);
}

function scheduleAdvanceTimer(code: string, delayMs = 3000) {
  const store = getGlobal();
  const key = code.toUpperCase();
  const existing = store.advanceTimers.get(key);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(() => {
    store.advanceTimers.delete(key);
    withRoomLock(key, () => {
      const r = store.rooms.get(key);
      if (!r || r.status !== "running") return;
      advanceToNextLotLocked(r);
    }).catch(() => {});
  }, delayMs);

  store.advanceTimers.set(key, timer);
}

function scheduleBotTurn(code: string) {
  const store = getGlobal();
  const key = code.toUpperCase();
  const existing = store.botTimers.get(key);
  if (existing) clearTimeout(existing);

  const room = store.rooms.get(key);
  if (!room || room.status !== "running" || !room.activeLot) return;
  const phase = room.activeLot.phase;
  const canBidPhase =
    phase === "opening" ||
    phase === "bidding" ||
    (phase === "final_call" && room.rules.allowBidsDuringFinalCall !== false);
  if (!canBidPhase) return;

  const botsEligible = room.teams.filter(
    (t) =>
      t.isBot &&
      t.controlMode !== "open" &&
      room.activeLot!.leadingTeamId !== t.id &&
      !room.activeLot!.passedTeamIds.includes(t.id)
  );
  if (botsEligible.length === 0) return;

  // Realistic human-like pacing delay (faster during final_call so bots can counter in time)
  const delay =
    phase === "final_call"
      ? 550 + Math.floor(Math.random() * 650)
      : phase === "opening"
      ? 1100 + Math.floor(Math.random() * 1100)
      : 900 + Math.floor(Math.random() * 1300);

  const expectedLot = room.activeLot.lotIndex;
  const expectedVersion = room.activeLot.bidVersion;

  const timer = setTimeout(() => {
    store.botTimers.delete(key);
    withRoomLock(key, () => {
      const r = store.rooms.get(key);
      if (
        !r ||
        r.status !== "running" ||
        !r.activeLot ||
        r.activeLot.lotIndex !== expectedLot ||
        r.activeLot.bidVersion !== expectedVersion
      ) {
        return;
      }
      const p = r.activeLot.phase;
      if (
        p !== "opening" &&
        p !== "bidding" &&
        !(p === "final_call" && r.rules.allowBidsDuringFinalCall !== false)
      ) {
        return;
      }

      const playersById = getPlayerMapForRules(r.rules);
      const player = playersById.get(r.activeLot.playerId);
      if (!player) return;

      const remainingPool = r.queuePlayerIds.slice(r.currentLotCursor + 1);
      const activeBots = r.teams.filter(
        (t) =>
          t.isBot &&
          t.controlMode !== "open" &&
          r.activeLot!.leadingTeamId !== t.id &&
          !r.activeLot!.passedTeamIds.includes(t.id)
      );

      if (!r.aiDecisionLogs) r.aiDecisionLogs = [];
      if (!r.aiSnapshots) r.aiSnapshots = {};

      // Shuffle so the same bot doesn't always fire first
      const shuffled = [...activeBots].sort(() => Math.random() - 0.5);
      const evaluatedDecisions: Array<{ bot: TeamState; decision: ReturnType<typeof BidDecisionEngine.decide> }> = [];

      for (const bot of shuffled) {
        const decision = BidDecisionEngine.decide({
          team: bot,
          allTeams: r.teams,
          player,
          lot: r.activeLot,
          rules: r.rules,
          playersById,
          remainingPoolPlayerIds: remainingPool,
        });
        evaluatedDecisions.push({ bot, decision });

        const { strategy, difficulty } = StrategyManager.getStrategy(bot, r.rules);
        const logEntry: AIDecisionLogEntry = {
          id: crypto.randomUUID(),
          timestamp: Date.now(),
          lotIndex: r.activeLot.lotIndex,
          playerId: player.id,
          playerName: player.fullName,
          teamId: bot.id,
          teamCode: bot.code,
          personality: strategy.personality,
          difficulty,
          action: decision.action,
          proposedBid: decision.proposedBid,
          maxBid: decision.maxBid,
          priority: decision.priority,
          addressedRequirement: decision.addressedRequirement,
          remainingPurseAfter: decision.remainingPurseAfter,
          confidence: decision.confidence,
          explanation: decision.explanation,
          breakdown: decision.breakdown,
        };
        r.aiDecisionLogs.unshift(logEntry);
        if (r.aiDecisionLogs.length > 140) r.aiDecisionLogs.length = 140;
        r.aiSnapshots[bot.id] = StrategyManager.buildSnapshot(
          bot,
          r.rules,
          playersById,
          decision.action,
          logEntry.timestamp
        ) as AISquadSnapshot;

        if (decision.action === "BID" && typeof decision.proposedBid === "number") {
          executeBidLocked(r, bot, player, decision.proposedBid, true, decision.explanation);
          return;
        }
      }

      // If no bot wanted to bid (and not in final_call), mark reluctant bots passed so game flows smoothly
      if (r.activeLot.phase === "opening" || r.activeLot.phase === "bidding") {
        for (const { bot, decision } of evaluatedDecisions) {
          if (decision.action === "PASS" || decision.action === "STOP") {
            executePassLocked(r, bot, true);
            if (!r.activeLot || (r.activeLot.phase !== "opening" && r.activeLot.phase !== "bidding")) {
              return;
            }
          }
        }
      }
    }).catch(() => {});
  }, delay);

  store.botTimers.set(key, timer);
}

function autoPassIneligibleTeamsLocked(room: AuctionRoomState, player: Player) {
  if (!room.activeLot) return;
  const playersById = getPlayerMapForRules(room.rules);
  const steps = getAvailableIncrementSteps(room.activeLot.currentBid, room.rules);
  const minNextBid =
    room.activeLot.leadingTeamId === null
      ? room.activeLot.basePrice
      : room.activeLot.currentBid + steps[0];

  for (const team of room.teams) {
    if (team.id === room.activeLot.leadingTeamId) continue;
    if (room.activeLot.passedTeamIds.includes(team.id)) continue;
    const check = canTeamBidOnPlayer(
      team,
      player,
      minNextBid,
      room.activeLot.leadingTeamId,
      room.activeLot.passedTeamIds,
      room.rules,
      playersById
    );
    if (!check.eligible) {
      room.activeLot.passedTeamIds.push(team.id);
      team.passedCurrentLot = true;
    }
  }
}

function executeBidLocked(
  room: AuctionRoomState,
  team: TeamState,
  player: Player,
  amount: number,
  isBot: boolean,
  botReason?: string
): BidRecord {
  const lot = room.activeLot!;
  const isOpening = lot.leadingTeamId === null;
  const increment = isOpening ? 0 : amount - lot.currentBid;

  const bid: BidRecord = {
    id: crypto.randomUUID(),
    lotIndex: lot.lotIndex,
    playerId: player.id,
    playerName: player.fullName,
    teamId: team.id,
    teamCode: team.code,
    teamName: team.name,
    amount,
    increment,
    timestamp: Date.now(),
    isOpening,
    isBot,
  };

  lot.phase = "bidding";
  lot.currentBid = amount;
  lot.leadingTeamId = team.id;
  lot.bidVersion += 1;
  lot.timerVersion = (lot.timerVersion ?? 0) + 1;
  lot.finalCallStartedAt = null;
  lot.finalCallDeadlineAt = null;
  lot.deadlineAt = Date.now() + room.rules.resetSecondsOnBid * 1000;
  lot.bids.unshift(bid);
  room.allBids.unshift(bid);
  if (room.allBids.length > 500) room.allBids.length = 500;
  team.totalBidsPlaced += 1;

  room.commentaryText = isOpening
    ? `${team.code} opens bidding for ${player.fullName} at ${formatINR(amount)}!`
    : `${team.code} raises to ${formatINR(amount)} (+${formatINR(increment)})!`;

  addEvent(room, "bid_placed", team.code, room.commentaryText, {
    amount,
    increment,
    isBot,
    reason: botReason,
  });

  // Auto-pass teams that can no longer afford minimum next raise
  autoPassIneligibleTeamsLocked(room, player);

  // If no other eligible team remains, sell immediately!
  const remainingCompetitors = room.teams.filter(
    (t) => t.id !== lot.leadingTeamId && !lot.passedTeamIds.includes(t.id)
  );
  if (remainingCompetitors.length === 0) {
    finalizeCurrentLotLocked(room);
    return bid;
  }

  emitRoom(room);
  scheduleDeadlineTimer(room.code);
  scheduleBotTurn(room.code);
  return bid;
}

function executePassLocked(room: AuctionRoomState, team: TeamState, silent = false) {
  const lot = room.activeLot;
  if (
    !lot ||
    (lot.phase !== "opening" && lot.phase !== "bidding" && lot.phase !== "final_call")
  )
    return;
  if (lot.leadingTeamId === team.id) {
    if (!silent) throw new Error("Leading bidder cannot pass.");
    return;
  }
  if (lot.passedTeamIds.includes(team.id)) return;

  lot.passedTeamIds.push(team.id);
  team.passedCurrentLot = true;
  if (!silent) {
    addEvent(room, "team_passed", team.code, `${team.code} passed on this player.`);
  }

  const remainingTeams = room.teams.filter((t) => !lot.passedTeamIds.includes(t.id));
  if (lot.leadingTeamId !== null && remainingTeams.length <= 1) {
    finalizeCurrentLotLocked(room);
    return;
  }
  if (lot.leadingTeamId === null && remainingTeams.length === 0) {
    finalizeCurrentLotLocked(room);
    return;
  }

  emitRoom(room);
}

function finalizeCurrentLotLocked(room: AuctionRoomState) {
  const lot = room.activeLot;
  if (
    !lot ||
    (lot.phase !== "opening" && lot.phase !== "bidding" && lot.phase !== "final_call")
  )
    return;

  clearRoomTimers(room.code);
  const playersById = getPlayerMapForRules(room.rules);
  const player = playersById.get(lot.playerId);
  if (!player) return;

  const validBids = lot.bids.filter((b) => !b.undone);

  if (lot.leadingTeamId) {
    const winner = room.teams.find((t) => t.id === lot.leadingTeamId);
    if (!winner) return;

    // Double-check uniqueness so a player can NEVER be sold twice
    const alreadySold = room.teams.some((t) => t.rosterPlayerIds.includes(player.id));
    if (alreadySold) {
      lot.phase = "unsold";
      emitRoom(room);
      scheduleAdvanceTimer(room.code);
      return;
    }

    const price = lot.currentBid;
    const welfareSurplus =
      room.rules.overseasFeeCapEnabled &&
      !player.isIndian &&
      price > room.rules.overseasFeeCapAmount
        ? price - room.rules.overseasFeeCapAmount
        : 0;

    // Atomic deduction + roster addition
    winner.remainingPurse = Math.max(0, winner.remainingPurse - price);
    winner.spentPurse += price;
    winner.rosterPlayerIds.push(player.id);
    winner.rosterPurchases[player.id] = price;

    lot.phase = "sold";
    lot.deadlineAt = null;
    lot.resultBanner = {
      status: "sold",
      teamCode: winner.code,
      teamName: winner.name,
      price,
      welfareSurplus,
      until: Date.now() + 5000,
    };

    const result: LotResult = {
      lotIndex: lot.lotIndex,
      playerId: player.id,
      playerName: player.fullName,
      primaryRole: player.primaryRole,
      country: player.country,
      isIndian: player.isIndian,
      basePrice: lot.basePrice,
      status: "sold",
      winningTeamId: winner.id,
      winningTeamCode: winner.code,
      winningPrice: price,
      welfareSurplus,
      round: lot.round,
      bidCount: validBids.length,
      soldAt: Date.now(),
    };
    room.results.unshift(result);
    room.unsoldPlayerIds = room.unsoldPlayerIds.filter((id) => id !== player.id);

    // Notify AI StrategyManager so every AI team adapts mid-auction (lost target pivots & bargains)
    const fairVal = estimateFairPlayerValue(player, room.rules);
    const biddersSet = new Set(validBids.map((b) => b.teamId));
    if (!room.aiSnapshots) room.aiSnapshots = {};
    for (const t of room.teams) {
      if (t.isBot && t.controlMode !== "open") {
        StrategyManager.recordLotOutcome(t, result, biddersSet.has(t.id), fairVal);
        room.aiSnapshots[t.id] = StrategyManager.buildSnapshot(
          t,
          room.rules,
          playersById,
          room.aiSnapshots[t.id]?.lastAction ?? null,
          room.aiSnapshots[t.id]?.lastDecisionAt ?? null
        );
      }
    }

    // Track missed sales for any currently disconnected participants so they catch up on reconnect
    for (const p of room.participants) {
      if (p.connectionStatus === "disconnected" || !p.connected) {
        p.missedSalesCount = (p.missedSalesCount || 0) + 1;
        p.missedLotIds = [...(p.missedLotIds || []).slice(-19), player.id];
      }
    }

    room.commentaryText = `SOLD! ${player.fullName} goes to ${winner.name} for ${formatINR(price)}${welfareSurplus > 0 ? ` (player fee capped at ${formatINR(room.rules.overseasFeeCapAmount)}, ${formatINR(welfareSurplus)} to welfare fund)` : ""}!`;
    addEvent(room, "player_sold", winner.code, room.commentaryText, {
      playerId: player.id,
      price,
      welfareSurplus,
    });
  } else {
    lot.phase = "unsold";
    lot.deadlineAt = null;
    lot.resultBanner = {
      status: "unsold",
      teamCode: null,
      teamName: null,
      price: null,
      welfareSurplus: 0,
      until: Date.now() + 2600,
    };

    room.results.unshift({
      lotIndex: lot.lotIndex,
      playerId: player.id,
      playerName: player.fullName,
      primaryRole: player.primaryRole,
      country: player.country,
      isIndian: player.isIndian,
      basePrice: lot.basePrice,
      status: "unsold",
      winningTeamId: null,
      winningTeamCode: null,
      winningPrice: null,
      welfareSurplus: 0,
      round: lot.round,
      bidCount: 0,
      soldAt: Date.now(),
    });
    if (!room.unsoldPlayerIds.includes(player.id)) {
      room.unsoldPlayerIds.push(player.id);
    }

    room.commentaryText = `UNSOLD! No takers for ${player.fullName} at ${formatINR(lot.basePrice)}.`;
    addEvent(room, "player_unsold", "Auctioneer", room.commentaryText, {
      playerId: player.id,
    });
  }

  emitRoom(room);
  scheduleAdvanceTimer(room.code, lot.phase === "sold" ? 5000 : 2800);
}

function advanceToNextLotLocked(room: AuctionRoomState) {
  if (isAuctionQuotaSatisfied(room)) {
    room.status = "completed";
    room.activeLot = null;
    room.commentaryText = `All ${room.teams.length} franchises have completed their squads! View final rankings.`;
    addEvent(room, "auction_completed", "System", room.commentaryText);
    emitRoom(room);
    return;
  }

  room.currentLotCursor += 1;
  if (room.currentLotCursor < room.queuePlayerIds.length) {
    presentLot(room, room.queuePlayerIds[room.currentLotCursor]);
    return;
  }

  // Automatic unsold round if enabled and Round 1 just finished
  if (room.round === 1 && room.rules.unsoldRoundEnabled && room.unsoldPlayerIds.length > 0) {
    room.round = 2;
    room.queuePlayerIds = [...room.unsoldPlayerIds];
    room.currentLotCursor = 0;
    addEvent(
      room,
      "unsold_round_started",
      "Auctioneer",
      `Accelerated Round 2 started with ${room.queuePlayerIds.length} unsold players.`
    );
    presentLot(room, room.queuePlayerIds[0]);
    return;
  }

  room.status = "completed";
  room.activeLot = null;
  room.commentaryText = "Auction complete! All lots finished. Explore team squads and 100-point rankings.";
  addEvent(room, "auction_completed", "System", room.commentaryText);
  emitRoom(room);
}

export async function placeBid(params: {
  code: string;
  actorId: string;
  teamId: string;
  amount: number;
  expectedBidVersion?: number;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    if (room.status !== "running") throw new Error("Auction is not currently running.");
    const lot = room.activeLot;
    if (
      !lot ||
      (lot.phase !== "opening" && lot.phase !== "bidding" && lot.phase !== "final_call")
    ) {
      throw new Error("No active bidding lot right now.");
    }
    if (lot.phase === "final_call" && room.rules.allowBidsDuringFinalCall === false) {
      throw new Error("New bids are disabled during FINAL CALL.");
    }
    const deadlineToCheck =
      lot.phase === "final_call" ? lot.finalCallDeadlineAt : lot.deadlineAt;
    if (deadlineToCheck && Date.now() > deadlineToCheck + 350) {
      throw new Error("Auction deadline already passed for this player.");
    }
    if (
      typeof params.expectedBidVersion === "number" &&
      params.expectedBidVersion !== lot.bidVersion
    ) {
      throw new Error("CONFLICT: Another bid was just accepted. Please review the new bid.");
    }

    const actor = room.participants.find((p) => p.id === params.actorId);
    if (!actor) throw new Error("Unauthorized participant.");
    const team = room.teams.find((t) => t.id === params.teamId);
    if (!team) throw new Error("Team not found.");

    // STRICT OWNERSHIP & AUCTIONEER SEPARATION:
    const isHost = actor.id === room.hostParticipantId;
    if (isHost && !room.soloMode && team.controlMode !== "host") {
      throw new Error(
        "The Auctioneer cannot place bids in multiplayer rooms. Only participating team controllers can bid."
      );
    }

    // Prevent simultaneous human and AI control on the same team
    if (team.controlMode === "temp_ai" || team.isBot) {
      throw new Error(
        `AI is currently controlling ${team.code}. Wait for the Auctioneer to restore human control.`
      );
    }

    // Reject bids from disconnected sessions
    if (actor.connectionStatus === "disconnected" || !actor.connected) {
      throw new Error("Reconnecting session cannot submit bids until connection is restored.");
    }

    const canHostBid = isHost && (room.soloMode || team.controlMode === "host");
    if (!team.managerIds.includes(actor.id) && !canHostBid) {
      throw new Error("You are not authorized to bid for this team.");
    }

    const playersById = getPlayerMapForRules(room.rules);
    const player = playersById.get(lot.playerId);
    if (!player) throw new Error("Player not found.");

    const amount = Math.round(params.amount);
    if (lot.leadingTeamId === null) {
      if (amount < lot.basePrice) {
        throw new Error(`Opening bid must be at least ${formatINR(lot.basePrice)}.`);
      }
    } else {
      const steps = getAvailableIncrementSteps(lot.currentBid, room.rules);
      const minStep = steps.length > 0 ? Math.min(...steps) : 500_000;
      const minValidBid = lot.currentBid + minStep;
      if (amount < minValidBid) {
        throw new Error(
          `Minimum valid raise is ${formatINR(minValidBid)} (+${formatINR(minStep)} increment).`
        );
      }
    }

    const check = canTeamBidOnPlayer(
      team,
      player,
      amount,
      lot.leadingTeamId,
      lot.passedTeamIds,
      room.rules,
      playersById
    );
    if (!check.eligible) {
      throw new Error(check.reason || "Team is ineligible to bid.");
    }

    executeBidLocked(room, team, player, amount, false);
    return room;
  });
}

export async function passCurrentLot(params: {
  code: string;
  actorId: string;
  teamId: string;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    const actor = room.participants.find((p) => p.id === params.actorId);
    if (!actor) throw new Error("Unauthorized.");
    const team = room.teams.find((t) => t.id === params.teamId);
    if (!team) throw new Error("Team not found.");
    const isHost = actor.id === room.hostParticipantId;
    const canHostPass = isHost && (room.soloMode || team.controlMode === "host");
    if (!team.managerIds.includes(actor.id) && !canHostPass) {
      throw new Error("You cannot pass for another team.");
    }
    executePassLocked(room, team, false);
    return room;
  });
}

export async function hostControl(params: {
  code: string;
  actorId: string;
  action:
    | "pause"
    | "resume"
    | "skip"
    | "next"
    | "undo"
    | "restart_lot"
    | "skip_intro"
    | "unsold_round"
    | "complete";
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    if (params.actorId !== room.hostParticipantId) {
      throw new Error("Only the host can perform this action.");
    }

    switch (params.action) {
      case "skip_intro": {
        if (room.status !== "intro") return room;
        clearRoomTimers(room.code);
        room.introEndsAt = null;
        room.status = "running";
        addEvent(room, "auction_started", "Host", "Opening ceremony skipped — bidding begins now!");
        presentLot(room, room.queuePlayerIds[0]);
        return room;
      }
      case "restart_lot": {
        const lot = room.activeLot;
        if (!lot) throw new Error("No active player lot to restart.");
        clearRoomTimers(room.code);
        for (const b of lot.bids) {
          b.undone = true;
          const m = room.allBids.find((x) => x.id === b.id);
          if (m) m.undone = true;
        }
        lot.bids = [];
        lot.currentBid = lot.basePrice;
        lot.leadingTeamId = null;
        lot.passedTeamIds = [];
        lot.phase = "opening";
        lot.finalCallStartedAt = null;
        lot.finalCallDeadlineAt = null;
        lot.remainingMsOnPause = null;
        lot.bidVersion += 1;
        lot.timerVersion = (lot.timerVersion ?? 0) + 1;
        lot.deadlineAt = Date.now() + room.rules.countdownSeconds * 1000;
        room.status = "running";
        addEvent(room, "bid_undone", "Host", "Restarted bidding for current player from base price.");
        emitRoom(room);
        scheduleDeadlineTimer(room.code);
        scheduleBotTurn(room.code);
        return room;
      }
      case "pause": {
        if (!room.rules.allowHostPause) throw new Error("Host pause is disabled in rules.");
        if (room.status !== "running") return room;
        clearRoomTimers(room.code);
        room.status = "paused";
        if (room.activeLot?.deadlineAt) {
          room.activeLot.remainingMsOnPause = Math.max(1000, room.activeLot.deadlineAt - Date.now());
          room.activeLot.deadlineAt = null;
          room.activeLot.finalCallDeadlineAt = null;
        }
        addEvent(room, "auction_paused", "Host", "Auction paused by host.");
        emitRoom(room);
        return room;
      }
      case "resume": {
        if (room.status !== "paused") return room;
        room.status = "running";
        if (
          room.activeLot &&
          (room.activeLot.phase === "opening" ||
            room.activeLot.phase === "bidding" ||
            room.activeLot.phase === "final_call")
        ) {
          const remaining = room.activeLot.remainingMsOnPause ?? room.rules.countdownSeconds * 1000;
          room.activeLot.deadlineAt = Date.now() + remaining;
          if (room.activeLot.phase === "final_call") {
            room.activeLot.finalCallDeadlineAt = room.activeLot.deadlineAt;
          }
          room.activeLot.remainingMsOnPause = null;
          scheduleDeadlineTimer(room.code);
          scheduleBotTurn(room.code);
        } else {
          advanceToNextLotLocked(room);
        }
        addEvent(room, "auction_resumed", "Host", "Auction resumed by host.");
        emitRoom(room);
        return room;
      }
      case "skip": {
        clearRoomTimers(room.code);
        if (room.activeLot) {
          addEvent(room, "lot_skipped", "Host", "Current player skipped by host.");
        }
        advanceToNextLotLocked(room);
        return room;
      }
      case "next": {
        clearRoomTimers(room.code);
        if (
          room.activeLot &&
          (room.activeLot.phase === "opening" ||
            room.activeLot.phase === "bidding" ||
            room.activeLot.phase === "final_call")
        ) {
          finalizeCurrentLotLocked(room);
        } else {
          advanceToNextLotLocked(room);
        }
        return room;
      }
      case "undo": {
        if (!room.rules.allowHostUndo) throw new Error("Undo is disabled in rules.");
        const lot = room.activeLot;
        if (
          lot &&
          (lot.phase === "opening" || lot.phase === "bidding" || lot.phase === "final_call") &&
          lot.bids.some((b) => !b.undone)
        ) {
          clearRoomTimers(room.code);
          const idx = lot.bids.findIndex((b) => !b.undone);
          const undoneBid = lot.bids[idx];
          undoneBid.undone = true;
          const match = room.allBids.find((b) => b.id === undoneBid.id);
          if (match) match.undone = true;

          const prev = lot.bids.find((b) => !b.undone);
          if (prev) {
            lot.currentBid = prev.amount;
            lot.leadingTeamId = prev.teamId;
            lot.phase = "bidding";
          } else {
            lot.currentBid = lot.basePrice;
            lot.leadingTeamId = null;
            lot.passedTeamIds = [];
            lot.phase = "opening";
          }
          lot.finalCallStartedAt = null;
          lot.finalCallDeadlineAt = null;
          lot.remainingMsOnPause = null;
          lot.bidVersion += 1;
          lot.timerVersion = (lot.timerVersion ?? 0) + 1;
          lot.deadlineAt = Date.now() + room.rules.countdownSeconds * 1000;
          addEvent(
            room,
            "bid_undone",
            "Host",
            `Undid bid of ${formatINR(undoneBid.amount)} by ${undoneBid.teamCode}. Timer reset.`
          );
          emitRoom(room);
          scheduleDeadlineTimer(room.code);
          scheduleBotTurn(room.code);
          return room;
        }
        // If current lot has zero active bids, restart its timer so bidding starts cleanly again
        if (lot && (lot.phase === "opening" || lot.phase === "bidding" || lot.phase === "final_call")) {
          clearRoomTimers(room.code);
          lot.currentBid = lot.basePrice;
          lot.leadingTeamId = null;
          lot.passedTeamIds = [];
          lot.phase = "opening";
          lot.finalCallStartedAt = null;
          lot.finalCallDeadlineAt = null;
          lot.remainingMsOnPause = null;
          lot.bidVersion += 1;
          lot.timerVersion = (lot.timerVersion ?? 0) + 1;
          lot.deadlineAt = Date.now() + room.rules.countdownSeconds * 1000;
          addEvent(room, "bid_undone", "Host", "Reset current player bidding to base price.");
          emitRoom(room);
          scheduleDeadlineTimer(room.code);
          scheduleBotTurn(room.code);
          return room;
        }
        // Otherwise undo the most recent sold result!
        const lastSoldIdx = room.results.findIndex((r) => r.status === "sold");
        if (lastSoldIdx >= 0) {
          const last = room.results[lastSoldIdx];
          if (last.winningTeamId && last.winningPrice !== null) {
            const team = room.teams.find((t) => t.id === last.winningTeamId);
            if (team) {
              team.remainingPurse += last.winningPrice;
              team.spentPurse = Math.max(0, team.spentPurse - last.winningPrice);
              team.rosterPlayerIds = team.rosterPlayerIds.filter((id) => id !== last.playerId);
              delete team.rosterPurchases[last.playerId];
            }
            room.results.splice(lastSoldIdx, 1);
            room.unsoldPlayerIds.push(last.playerId);
            addEvent(
              room,
              "sale_undone",
              "Host",
              `Reversed sale of ${last.playerName} (${formatINR(last.winningPrice)} refunded to ${last.winningTeamCode}).`
            );
            emitRoom(room);
            return room;
          }
        }
        throw new Error("Nothing available to undo.");
      }
      case "unsold_round": {
        if (room.unsoldPlayerIds.length === 0) throw new Error("No unsold players to bring back.");
        clearRoomTimers(room.code);
        room.status = "running";
        room.round += 1;
        room.queuePlayerIds = [...room.unsoldPlayerIds];
        room.currentLotCursor = 0;
        addEvent(
          room,
          "unsold_round_started",
          "Host",
          `Round ${room.round} launched with ${room.queuePlayerIds.length} unsold players.`
        );
        presentLot(room, room.queuePlayerIds[0]);
        return room;
      }
      case "complete": {
        clearRoomTimers(room.code);
        room.status = "completed";
        room.activeLot = null;
        addEvent(room, "auction_completed", "Host", "Auction finalized early by host.");
        emitRoom(room);
        return room;
      }
    }
  });
}

export async function toggleWatchlist(params: {
  code: string;
  actorId: string;
  playerId: string;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    const actor = room.participants.find((p) => p.id === params.actorId);
    if (!actor?.teamId) throw new Error("Join a team first to maintain a private watchlist.");
    const team = room.teams.find((t) => t.id === actor.teamId);
    if (!team) throw new Error("Team not found.");

    if (team.watchlistPlayerIds.includes(params.playerId)) {
      team.watchlistPlayerIds = team.watchlistPlayerIds.filter((id) => id !== params.playerId);
    } else {
      team.watchlistPlayerIds.push(params.playerId);
    }
    emitRoom(room);
    return room;
  });
}

/**
 * Section 22: Heartbeat & automatic disconnection detection.
 * Uses configurable grace period (default 10s) and reconnection window (default 2 min).
 * Reserves the disconnected player's team and optionally auto-pauses active bidding.
 */
export async function recordHeartbeat(params: {
  code: string;
  actorId: string;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    const now = Date.now();
    const actor = room.participants.find((p) => p.id === params.actorId);
    if (actor) {
      const wasDisconnected =
        actor.connectionStatus === "disconnected" ||
        actor.connectionStatus === "reconnecting" ||
        !actor.connected;
      actor.lastSeenAt = now;
      actor.connected = true;
      actor.connectionStatus = "connected";
      actor.disconnectedAt = null;
      actor.reconnectDeadline = null;
      if (wasDisconnected) {
        const team = room.teams.find((t) => t.id === (actor.teamId || actor.reservedTeamId));
        if (team) {
          actor.teamId = team.id;
          if (team.controlMode !== "temp_ai" && team.controlMode !== "host") {
            team.isBot = false;
            team.controlMode = "human";
          }
        }
        addEvent(
          room,
          "participant_reconnected",
          actor.name,
          team
            ? `${actor.name} reconnected to ${team.name} (${team.code}).`
            : `${actor.name} reconnected.`
        );
        maybeAutoResumeOnReconnectLocked(room);
        emitRoom(room);
      }
    }

    sweepDisconnectedParticipantsLocked(room, now);
    return room;
  });
}

export async function markParticipantDisconnected(params: {
  code: string;
  actorId: string;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    const actor = room.participants.find((p) => p.id === params.actorId);
    if (!actor || actor.connectionStatus === "disconnected") return room;
    applyDisconnectToParticipantLocked(room, actor, Date.now());
    emitRoom(room);
    return room;
  });
}

function maybeAutoResumeOnReconnectLocked(room: AuctionRoomState) {
  if (
    room.status !== "paused" ||
    !room.autoPausedReason ||
    !room.autoPausedReason.startsWith("Waiting for ")
  ) {
    return;
  }
  const stillWaiting = room.participants.some(
    (p) =>
      !p.isBot &&
      p.role !== "spectator" &&
      p.teamId !== null &&
      (p.connectionStatus === "disconnected" || !p.connected)
  );
  if (stillWaiting) return;

  room.status = "running";
  room.autoPausedReason = null;
  if (
    room.activeLot &&
    (room.activeLot.phase === "opening" ||
      room.activeLot.phase === "bidding" ||
      room.activeLot.phase === "final_call")
  ) {
    const remaining = room.activeLot.remainingMsOnPause ?? room.rules.countdownSeconds * 1000;
    room.activeLot.deadlineAt = Date.now() + remaining;
    if (room.activeLot.phase === "final_call") {
      room.activeLot.finalCallDeadlineAt = room.activeLot.deadlineAt;
    }
    room.activeLot.remainingMsOnPause = null;
    scheduleDeadlineTimer(room.code);
    scheduleBotTurn(room.code);
  }
  addEvent(room, "auction_resumed", "System", "Player reconnected — auction automatically resumed!");
}

function applyDisconnectToParticipantLocked(
  room: AuctionRoomState,
  p: AuctionRoomState["participants"][number],
  now: number
) {
  const windowSec = room.rules.reconnectWindowSeconds ?? 20;
  const windowMs = windowSec * 1000;
  p.connected = false;
  p.connectionStatus = "disconnected";
  p.disconnectedAt = now;
  p.reconnectDeadline = now + windowMs;

  const team = p.teamId ? room.teams.find((t) => t.id === p.teamId) : null;
  if (team) {
    team.reservedForParticipantId = p.id;
    p.reservedTeamId = team.id;
    p.lastTeamId = team.id;
  }

  addEvent(
    room,
    "participant_disconnected",
    p.name,
    team
      ? `${p.name} (${team.name}) disconnected. Team paused & held for ${windowSec}s before releasing device.`
      : `${p.name} disconnected.`
  );

  const isActiveLot =
    room.status === "running" &&
    room.activeLot &&
    (room.activeLot.phase === "opening" ||
      room.activeLot.phase === "bidding" ||
      room.activeLot.phase === "final_call");
  if (
    isActiveLot &&
    team &&
    room.rules.autoPauseOnDisconnect &&
    !room.activeLot!.passedTeamIds.includes(team.id)
  ) {
    clearRoomTimers(room.code);
    room.status = "paused";
    room.autoPausedReason = `Waiting for ${p.name} (${team.code}) to reconnect.`;
    if (room.activeLot!.deadlineAt) {
      room.activeLot!.remainingMsOnPause = Math.max(2000, room.activeLot!.deadlineAt - now);
      room.activeLot!.deadlineAt = null;
      if (room.activeLot!.phase === "final_call") {
        room.activeLot!.finalCallDeadlineAt = null;
      }
    }
    addEvent(
      room,
      "auction_paused",
      "System",
      `Auto-paused: ${team.name} (${p.name}) disconnected during active bidding.`
    );
  }
}

function sweepDisconnectedParticipantsLocked(room: AuctionRoomState, now: number) {
  const graceMs = (room.rules.disconnectGraceSeconds ?? 8) * 1000;
  let changed = false;

  for (const p of room.participants) {
    if (p.isBot || p.role === "spectator") continue;
    const elapsed = now - p.lastSeenAt;
    if (elapsed > graceMs && p.connectionStatus !== "disconnected") {
      applyDisconnectToParticipantLocked(room, p, now);
      changed = true;
    } else if (
      p.connectionStatus === "disconnected" &&
      p.reconnectDeadline &&
      now > p.reconnectDeadline &&
      p.teamId
    ) {
      const team = room.teams.find((t) => t.id === p.teamId);
      if (team && (team.controlMode === "human" || team.reservedForParticipantId === p.id)) {
        if (room.rules.autoAiAfterTimeout) {
          team.isBot = true;
          team.controlMode = "temp_ai";
          team.tempAiDifficulty = room.rules.aiDifficulty;
          addEvent(
            room,
            "temp_ai_assigned",
            "System",
            `Reconnect timeout expired — temporary AI (${room.rules.aiDifficulty}) assigned to ${team.code}.`
          );
        } else {
          // Release old device session lock after timeout while KEEPING ALL sold players & purse intact!
          p.lastTeamId = team.id;
          team.managerIds = team.managerIds.filter((id) => id !== p.id);
          if (team.reservedForParticipantId === p.id) {
            team.reservedForParticipantId = null;
          }
          p.teamId = null;
          p.reservedTeamId = null;
          p.reconnectDeadline = null;
          if (team.managerIds.length === 0) {
            team.isBot = false;
            team.controlMode = "open";
          }
          addEvent(
            room,
            "participant_disconnected",
            "System",
            `Old device for ${p.name} removed from ${team.code} after timeout. Sold players & purse preserved — scan QR to rejoin on any device!`
          );
        }
        changed = true;
      }
    }
  }

  if (changed) emitRoom(room);
}

/**
 * Dedicated Auctioneer Disconnection Management & Explicit Lot Actions.
 */
export async function manageParticipantOrLot(params: {
  code: string;
  actorId: string;
  action:
    | "wait"
    | "continue"
    | "temp_ai"
    | "restore_human"
    | "host_take_control"
    | "release_device"
    | "forfeit"
    | "transfer_host"
    | "mark_sold"
    | "mark_unsold"
    | "clear_missed";
  teamId?: string;
  targetParticipantId?: string;
  difficulty?: AIDifficulty;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");

    // Any participant can clear their own missed-sales catch-up banner
    if (params.action === "clear_missed") {
      const p = room.participants.find((x) => x.id === params.actorId);
      if (p) {
        p.missedSalesCount = 0;
        p.missedLotIds = [];
        emitRoom(room);
      }
      return room;
    }

    if (params.actorId !== room.hostParticipantId) {
      throw new Error("Only the Auctioneer/Host can perform this management action.");
    }

    switch (params.action) {
      case "wait": {
        if (room.status === "running") {
          clearRoomTimers(room.code);
          room.status = "paused";
          if (room.activeLot?.deadlineAt) {
            room.activeLot.remainingMsOnPause = Math.max(2000, room.activeLot.deadlineAt - Date.now());
            room.activeLot.deadlineAt = null;
          }
        }
        room.autoPausedReason = "Auctioneer chose to wait for disconnected participant.";
        addEvent(room, "auction_paused", "Auctioneer", room.autoPausedReason);
        emitRoom(room);
        return room;
      }
      case "continue": {
        room.autoPausedReason = null;
        if (room.status === "paused") {
          room.status = "running";
          if (room.activeLot && (room.activeLot.phase === "opening" || room.activeLot.phase === "bidding")) {
            const rem = room.activeLot.remainingMsOnPause ?? room.rules.countdownSeconds * 1000;
            room.activeLot.deadlineAt = Date.now() + rem;
            room.activeLot.remainingMsOnPause = null;
            scheduleDeadlineTimer(room.code);
            scheduleBotTurn(room.code);
          } else {
            advanceToNextLotLocked(room);
          }
        }
        addEvent(room, "auction_resumed", "Auctioneer", "Auctioneer resumed the auction.");
        emitRoom(room);
        return room;
      }
      case "temp_ai": {
        if (!room.rules.allowTempAiTakeover) {
          throw new Error("Temporary AI takeover is disabled in room rules.");
        }
        const team = room.teams.find((t) => t.id === params.teamId);
        if (!team) throw new Error("Team not found.");
        team.isBot = true;
        team.controlMode = "temp_ai";
        team.tempAiDifficulty = params.difficulty || room.rules.aiDifficulty;
        addEvent(
          room,
          "temp_ai_assigned",
          "Auctioneer",
          `Temporary AI (${team.tempAiDifficulty}) assigned to ${team.name}. Original human seat remains reserved.`
        );
        emitRoom(room);
        if (room.status === "running") scheduleBotTurn(room.code);
        return room;
      }
      case "restore_human": {
        const team = room.teams.find((t) => t.id === params.teamId);
        if (!team) throw new Error("Team not found.");
        team.isBot = false;
        team.controlMode = "human";
        team.tempAiDifficulty = null;
        addEvent(
          room,
          "human_control_restored",
          "Auctioneer",
          `Human control restored for ${team.name}. Temporary AI stood down.`
        );
        emitRoom(room);
        return room;
      }
      case "host_take_control": {
        const team = room.teams.find((t) => t.id === params.teamId);
        if (!team) throw new Error("Team not found.");
        team.isBot = false;
        team.controlMode = "host";
        addEvent(
          room,
          "host_take_control",
          "Auctioneer",
          `Auctioneer temporarily assumed control of ${team.name} (audit logged).`
        );
        emitRoom(room);
        return room;
      }
      case "release_device": {
        const p = room.participants.find((x) => x.id === params.targetParticipantId);
        const tid = params.teamId || p?.teamId || p?.reservedTeamId || p?.lastTeamId || null;
        if (tid) {
          const team = room.teams.find((t) => t.id === tid);
          if (team) {
            if (p) team.managerIds = team.managerIds.filter((id) => id !== p.id);
            else team.managerIds = [];
            team.reservedForParticipantId = null;
            if (team.managerIds.length === 0) {
              team.isBot = false;
              team.controlMode = "open";
            }
            addEvent(
              room,
              "participant_disconnected",
              "Auctioneer",
              `Removed old device for ${p?.name || "player"} from ${team.code}. Sold players & purse preserved — scan QR to rejoin on a different device!`
            );
          }
        }
        if (p && p.id !== room.hostParticipantId) {
          room.participants = room.participants.filter((x) => x.id !== p.id);
        }
        emitRoom(room);
        return room;
      }
      case "forfeit": {
        const p = room.participants.find((x) => x.id === params.targetParticipantId);
        if (!p || p.id === room.hostParticipantId) {
          throw new Error("Invalid participant to forfeit.");
        }
        const tid = params.teamId || p.teamId || p.reservedTeamId || p.lastTeamId;
        if (tid) {
          const team = room.teams.find((t) => t.id === tid);
          if (team) {
            team.managerIds = team.managerIds.filter((id) => id !== p.id);
            team.reservedForParticipantId = null;
            team.isBot = true;
            team.controlMode = "ai";
            team.tempAiDifficulty = null;
          }
        }
        room.participants = room.participants.filter((x) => x.id !== p.id);
        addEvent(room, "participant_forfeited", "Auctioneer", `${p.name} removed — team converted to AI.`);
        emitRoom(room);
        if (room.status === "running") scheduleBotTurn(room.code);
        return room;
      }
      case "transfer_host": {
        const nextHost = room.participants.find((x) => x.id === params.targetParticipantId);
        if (!nextHost) throw new Error("Target participant not found.");
        const oldHost = room.participants.find((x) => x.id === room.hostParticipantId);
        if (oldHost) oldHost.role = oldHost.teamId ? "manager" : "spectator";
        room.hostParticipantId = nextHost.id;
        nextHost.role = room.soloMode ? "host" : "auctioneer";
        if (!room.soloMode && nextHost.teamId) {
          const t = room.teams.find((x) => x.id === nextHost.teamId);
          if (t) {
            t.managerIds = t.managerIds.filter((id) => id !== nextHost.id);
            if (t.managerIds.length === 0) {
              t.isBot = true;
              t.controlMode = "ai";
            }
          }
          nextHost.teamId = null;
          nextHost.reservedTeamId = null;
        }
        addEvent(room, "host_transferred", "Auctioneer", `Auctioneer privileges transferred to ${nextHost.name}.`);
        emitRoom(room);
        return room;
      }
      case "mark_sold": {
        if (!room.activeLot || !room.activeLot.leadingTeamId) {
          throw new Error("No leading bid exists to mark player SOLD.");
        }
        finalizeCurrentLotLocked(room);
        return room;
      }
      case "mark_unsold": {
        if (!room.activeLot) throw new Error("No active lot.");
        room.activeLot.leadingTeamId = null;
        finalizeCurrentLotLocked(room);
        return room;
      }
    }
  });
}

function ensureVoiceState(room: AuctionRoomState) {
  if (!room.voiceState) {
    room.voiceState = {
      enabledForRoom: true,
      allMutedByHost: false,
      hostMutedParticipantIds: [],
      micEnabledParticipantIds: [],
    };
  }
  return room.voiceState;
}

/**
 * Room-isolated real-time chat message persistence (no external service needed).
 */
export async function postChatMessage(params: {
  code: string;
  actorId: string;
  text: string;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    const actor = room.participants.find((p) => p.id === params.actorId);
    if (!actor) throw new Error("Unauthorized chat sender.");
    const clean = params.text.trim().slice(0, 600);
    if (!clean) throw new Error("Message cannot be empty.");

    const team = actor.teamId ? room.teams.find((t) => t.id === actor.teamId) : null;
    if (!room.chatMessages) room.chatMessages = [];
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      senderId: actor.id,
      senderName: actor.name,
      senderRole: actor.role,
      teamCode: team?.code || null,
      teamName: team?.name || null,
      text: clean,
      timestamp: Date.now(),
      isSystem: false,
    };
    room.chatMessages.push(msg);
    if (room.chatMessages.length > 300) {
      room.chatMessages = room.chatMessages.slice(-300);
    }
    emitRoom(room);
    return room;
  });
}

/**
 * Tracks live microphone status on server while enforcing Host Mute & Room Voice Disable.
 * Host mute ALWAYS overrides personal preferences and survives refresh/reconnect!
 */
export async function setMicStatus(params: {
  code: string;
  actorId: string;
  enabled: boolean;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    const actor = room.participants.find((p) => p.id === params.actorId);
    if (!actor) throw new Error("Unauthorized.");
    const vs = ensureVoiceState(room);

    if (params.enabled) {
      if (!vs.enabledForRoom && actor.id !== room.hostParticipantId) {
        throw new Error("Voice chat is currently disabled by the Auctioneer.");
      }
      if (
        (vs.allMutedByHost || vs.hostMutedParticipantIds.includes(actor.id)) &&
        actor.id !== room.hostParticipantId
      ) {
        throw new Error("Your microphone is muted by the Auctioneer.");
      }
      if (!vs.micEnabledParticipantIds.includes(actor.id)) {
        vs.micEnabledParticipantIds.push(actor.id);
      }
    } else {
      vs.micEnabledParticipantIds = vs.micEnabledParticipantIds.filter((id) => id !== actor.id);
    }
    emitRoom(room);
    return room;
  });
}

/**
 * Strict backend-enforced Auctioneer voice moderation controls.
 * Persists across refresh and reconnect.
 */
export async function moderateVoice(params: {
  code: string;
  actorId: string;
  action:
    | "mute_participant"
    | "unmute_participant"
    | "mute_all"
    | "unmute_all"
    | "disable_room_voice"
    | "enable_room_voice";
  targetParticipantId?: string;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    if (params.actorId !== room.hostParticipantId) {
      throw new Error("Only the Auctioneer can moderate room voice chat.");
    }
    const vs = ensureVoiceState(room);

    switch (params.action) {
      case "mute_participant": {
        if (!params.targetParticipantId) throw new Error("Target participant required.");
        if (!vs.hostMutedParticipantIds.includes(params.targetParticipantId)) {
          vs.hostMutedParticipantIds.push(params.targetParticipantId);
        }
        vs.micEnabledParticipantIds = vs.micEnabledParticipantIds.filter(
          (id) => id !== params.targetParticipantId
        );
        const target = room.participants.find((p) => p.id === params.targetParticipantId);
        addEvent(room, "commentary", "Auctioneer", `Muted ${target?.name || "participant"} for the room.`);
        break;
      }
      case "unmute_participant": {
        if (!params.targetParticipantId) throw new Error("Target participant required.");
        vs.hostMutedParticipantIds = vs.hostMutedParticipantIds.filter(
          (id) => id !== params.targetParticipantId
        );
        const target = room.participants.find((p) => p.id === params.targetParticipantId);
        addEvent(room, "commentary", "Auctioneer", `Unmuted ${target?.name || "participant"}.`);
        break;
      }
      case "mute_all": {
        vs.allMutedByHost = true;
        vs.micEnabledParticipantIds = vs.micEnabledParticipantIds.filter(
          (id) => id === room.hostParticipantId
        );
        addEvent(room, "commentary", "Auctioneer", "Muted all participants in voice chat.");
        break;
      }
      case "unmute_all": {
        vs.allMutedByHost = false;
        vs.hostMutedParticipantIds = [];
        addEvent(room, "commentary", "Auctioneer", "Unmuted everyone in voice chat.");
        break;
      }
      case "disable_room_voice": {
        vs.enabledForRoom = false;
        vs.micEnabledParticipantIds = [];
        addEvent(room, "commentary", "Auctioneer", "Voice chat disabled for this room.");
        break;
      }
      case "enable_room_voice": {
        vs.enabledForRoom = true;
        addEvent(room, "commentary", "Auctioneer", "Voice chat re-enabled for this room.");
        break;
      }
    }

    emitRoom(room);
    return room;
  });
}

function appendAudit(
  room: AuctionRoomState,
  action: NonNullable<AuctionRoomState["adminAuditLog"]>[number]["action"],
  auctioneer: string,
  target: string,
  previousValue: string,
  newValue: string,
  reason?: string
) {
  if (!room.adminAuditLog) room.adminAuditLog = [];
  room.adminAuditLog.unshift({
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    action,
    auctioneer,
    target,
    previousValue,
    newValue,
    reason,
  });
  if (room.adminAuditLog.length > 250) room.adminAuditLog.length = 250;
}

/**
 * Strict server-enforced Auctioneer Override & Administrative Controls:
 * Force Sell, Mark Unsold, Reverse Sale (refund atomically), Adjust Bid, Adjust Timer,
 * Kick with reason (keeps team intact), Ban (revokes tokens + blocks rejoin).
 */
export async function executeAuctioneerOverride(params: {
  code: string;
  actorId: string;
  action:
    | "force_sell"
    | "mark_unsold"
    | "reverse_sale"
    | "adjust_bid"
    | "adjust_timer"
    | "kick"
    | "ban";
  teamId?: string;
  price?: number;
  allowRuleOverride?: boolean;
  playerId?: string;
  secondsDelta?: number;
  targetParticipantId?: string;
  teamHandling?: "vacant" | "ai" | "host";
  reason?: string;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const store = getGlobal();
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    if (params.actorId !== room.hostParticipantId) {
      throw new Error("Only the authenticated Auctioneer can execute administrative overrides.");
    }
    const hostName = room.participants.find((p) => p.id === room.hostParticipantId)?.name || "Auctioneer";
    const playersById = getPlayerMapForRules(room.rules);

    switch (params.action) {
      case "force_sell": {
        const lot = room.activeLot;
        if (!lot) throw new Error("No active player on stage.");
        const player = playersById.get(lot.playerId);
        if (!player) throw new Error("Player not found.");
        const winningTeamId = params.teamId || lot.leadingTeamId;
        if (!winningTeamId) throw new Error("Select a winning team to force sell.");
        const team = room.teams.find((t) => t.id === winningTeamId);
        if (!team) throw new Error("Selected team not found.");
        const finalPrice = Math.max(0, Math.round(params.price ?? lot.currentBid));

        // Duplicate sale prevention
        if (room.teams.some((t) => t.rosterPlayerIds.includes(player.id))) {
          throw new Error(`${player.fullName} has already been sold to a team.`);
        }

        if (!params.allowRuleOverride) {
          if (finalPrice > team.remainingPurse) {
            throw new Error(`Insufficient purse (${formatINR(team.remainingPurse)} remaining). Enable rule override to bypass.`);
          }
          if (team.rosterPlayerIds.length >= room.rules.maxSquadSize) {
            throw new Error(`${team.code} has reached max squad size (${room.rules.maxSquadSize}).`);
          }
          if (room.rules.overseasLimitEnabled && !player.isIndian) {
            const ovCount = team.rosterPlayerIds.filter((id) => !playersById.get(id)?.isIndian).length;
            if (ovCount >= room.rules.maxOverseasInSquad) {
              throw new Error(`${team.code} overseas limit (${room.rules.maxOverseasInSquad}) reached.`);
            }
          }
        }

        clearRoomTimers(room.code);
        const prevVal = lot.leadingTeamId
          ? `${room.teams.find((t) => t.id === lot.leadingTeamId)?.code} ${formatINR(lot.currentBid)}`
          : `Unopened (${formatINR(lot.basePrice)})`;

        team.remainingPurse = Math.max(0, team.remainingPurse - finalPrice);
        team.spentPurse += finalPrice;
        team.rosterPlayerIds.push(player.id);
        team.rosterPurchases[player.id] = finalPrice;

        const welfareSurplus =
          room.rules.overseasFeeCapEnabled &&
          !player.isIndian &&
          finalPrice > room.rules.overseasFeeCapAmount
            ? finalPrice - room.rules.overseasFeeCapAmount
            : 0;

        lot.leadingTeamId = team.id;
        lot.currentBid = finalPrice;
        lot.phase = "sold";
        lot.deadlineAt = null;
        lot.resultBanner = {
          status: "sold",
          teamCode: team.code,
          teamName: team.name,
          price: finalPrice,
          welfareSurplus,
          until: Date.now() + 5000,
        };

        room.results.unshift({
          lotIndex: lot.lotIndex,
          playerId: player.id,
          playerName: player.fullName,
          primaryRole: player.primaryRole,
          country: player.country,
          isIndian: player.isIndian,
          basePrice: lot.basePrice,
          status: "sold",
          winningTeamId: team.id,
          winningTeamCode: team.code,
          winningPrice: finalPrice,
          welfareSurplus,
          round: lot.round,
          bidCount: lot.bids.filter((b) => !b.undone).length,
          soldAt: Date.now(),
        });
        room.unsoldPlayerIds = room.unsoldPlayerIds.filter((id) => id !== player.id);

        appendAudit(
          room,
          "force_sell",
          hostName,
          player.fullName,
          prevVal,
          `SOLD to ${team.code} for ${formatINR(finalPrice)}`,
          params.reason || (params.allowRuleOverride ? "Manual override approved" : "Auctioneer force sell")
        );
        room.commentaryText = `FORCED SALE: ${player.fullName} awarded to ${team.name} for ${formatINR(finalPrice)} by Auctioneer.`;
        addEvent(room, "player_sold", "Auctioneer", room.commentaryText);
        emitRoom(room);
        scheduleAdvanceTimer(room.code, 5000);
        return room;
      }

      case "mark_unsold": {
        const lot = room.activeLot;
        if (!lot) throw new Error("No active lot.");
        const player = playersById.get(lot.playerId);
        if (!player) throw new Error("Player not found.");
        clearRoomTimers(room.code);
        const prev = lot.leadingTeamId
          ? `${room.teams.find((t) => t.id === lot.leadingTeamId)?.code} ${formatINR(lot.currentBid)}`
          : "No bids";

        lot.leadingTeamId = null;
        lot.phase = "unsold";
        lot.deadlineAt = null;
        lot.resultBanner = {
          status: "unsold",
          teamCode: null,
          teamName: null,
          price: null,
          welfareSurplus: 0,
          until: Date.now() + 2600,
        };
        room.results.unshift({
          lotIndex: lot.lotIndex,
          playerId: player.id,
          playerName: player.fullName,
          primaryRole: player.primaryRole,
          country: player.country,
          isIndian: player.isIndian,
          basePrice: lot.basePrice,
          status: "unsold",
          winningTeamId: null,
          winningTeamCode: null,
          winningPrice: null,
          welfareSurplus: 0,
          round: lot.round,
          bidCount: lot.bids.filter((b) => !b.undone).length,
          soldAt: Date.now(),
        });
        if (!room.unsoldPlayerIds.includes(player.id)) room.unsoldPlayerIds.push(player.id);
        appendAudit(room, "mark_unsold", hostName, player.fullName, prev, "MARKED UNSOLD", params.reason);
        room.commentaryText = `MARKED UNSOLD: ${player.fullName} cancelled by Auctioneer (no purse deducted).`;
        addEvent(room, "player_unsold", "Auctioneer", room.commentaryText);
        emitRoom(room);
        scheduleAdvanceTimer(room.code, 5000);
        return room;
      }

      case "reverse_sale": {
        if (!params.playerId) throw new Error("playerId required to reverse sale.");
        const rIdx = room.results.findIndex(
          (r) => r.playerId === params.playerId && r.status === "sold"
        );
        if (rIdx < 0) throw new Error("No completed sale found for that player (prevents double refund).");
        const soldRecord = room.results[rIdx];
        const team = room.teams.find((t) => t.id === soldRecord.winningTeamId);
        const refund = soldRecord.winningPrice || 0;
        if (team) {
          team.remainingPurse += refund;
          team.spentPurse = Math.max(0, team.spentPurse - refund);
          team.rosterPlayerIds = team.rosterPlayerIds.filter((id) => id !== soldRecord.playerId);
          delete team.rosterPurchases[soldRecord.playerId];
        }
        soldRecord.status = "unsold";
        soldRecord.winningTeamId = null;
        soldRecord.winningTeamCode = null;
        soldRecord.winningPrice = null;
        if (!room.unsoldPlayerIds.includes(soldRecord.playerId)) {
          room.unsoldPlayerIds.push(soldRecord.playerId);
        }
        appendAudit(
          room,
          "reverse_sale",
          hostName,
          soldRecord.playerName,
          `SOLD to ${team?.code || "?"} (${formatINR(refund)})`,
          `REVERSED → Refunded ${formatINR(refund)} & marked Unsold`,
          params.reason
        );
        addEvent(room, "sale_undone", "Auctioneer", `Reversed sale of ${soldRecord.playerName}; refunded ${formatINR(refund)} to ${team?.code || "team"}.`);
        emitRoom(room);
        return room;
      }

      case "adjust_bid": {
        const lot = room.activeLot;
        if (!lot || (lot.phase !== "opening" && lot.phase !== "bidding")) {
          throw new Error("No active bidding lot to adjust.");
        }
        if (typeof params.price !== "number" || params.price < 0) {
          throw new Error("Valid bid amount required.");
        }
        const prev = formatINR(lot.currentBid);
        lot.currentBid = Math.round(params.price);
        lot.bidVersion += 1;
        appendAudit(room, "adjust_bid", hostName, lot.playerId, prev, formatINR(lot.currentBid), params.reason);
        addEvent(room, "commentary", "Auctioneer", `Bid manually adjusted from ${prev} to ${formatINR(lot.currentBid)}.`);
        emitRoom(room);
        return room;
      }

      case "adjust_timer": {
        const lot = room.activeLot;
        if (!lot || (lot.phase !== "opening" && lot.phase !== "bidding")) {
          throw new Error("No active timer to adjust.");
        }
        const deltaMs = Math.round((params.secondsDelta ?? 10) * 1000);
        if (room.status === "paused") {
          const prev = lot.remainingMsOnPause ?? room.rules.countdownSeconds * 1000;
          lot.remainingMsOnPause = Math.max(3000, prev + deltaMs);
          appendAudit(room, "adjust_timer", hostName, "Auction Clock", `${Math.round(prev / 1000)}s`, `${Math.round(lot.remainingMsOnPause / 1000)}s`, params.reason);
        } else if (lot.deadlineAt) {
          const prevSec = Math.max(0, Math.round((lot.deadlineAt - Date.now()) / 1000));
          lot.deadlineAt = Math.max(Date.now() + 3000, lot.deadlineAt + deltaMs);
          const nextSec = Math.max(0, Math.round((lot.deadlineAt - Date.now()) / 1000));
          appendAudit(room, "adjust_timer", hostName, "Auction Clock", `${prevSec}s`, `${nextSec}s`, params.reason);
          scheduleDeadlineTimer(room.code);
        }
        emitRoom(room);
        return room;
      }

      case "kick":
      case "ban": {
        if (!params.targetParticipantId) throw new Error("Participant ID required.");
        if (params.targetParticipantId === room.hostParticipantId) {
          throw new Error("Cannot kick or ban the Auctioneer.");
        }
        const pIdx = room.participants.findIndex((p) => p.id === params.targetParticipantId);
        if (pIdx < 0) throw new Error("Participant not found.");
        const [removed] = room.participants.splice(pIdx, 1);

        // Revoke active session tokens immediately so kicked/banned users cannot reuse old tokens
        for (const [tok, info] of store.tokens.entries()) {
          if (info.roomCode === room.code && info.participantId === removed.id) {
            if (params.action === "ban") {
              if (!room.bannedTokens) room.bannedTokens = [];
              room.bannedTokens.push(tok);
            }
            store.tokens.delete(tok);
          }
        }
        if (params.action === "ban") {
          if (!room.bannedNames) room.bannedNames = [];
          room.bannedNames.push(removed.name);
        }

        // Remove from voice chat immediately
        const vs = ensureVoiceState(room);
        vs.micEnabledParticipantIds = vs.micEnabledParticipantIds.filter((id) => id !== removed.id);
        vs.hostMutedParticipantIds = vs.hostMutedParticipantIds.filter((id) => id !== removed.id);

        // Keep team, squad & purse 100% intact!
        const tid = removed.teamId || removed.reservedTeamId;
        let teamStateDesc = "No team";
        if (tid) {
          const team = room.teams.find((t) => t.id === tid);
          if (team) {
            team.managerIds = team.managerIds.filter((id) => id !== removed.id);
            team.reservedForParticipantId = null;
            if (params.teamHandling === "ai") {
              team.isBot = true;
              team.controlMode = "temp_ai";
              team.tempAiDifficulty = room.rules.aiDifficulty;
              teamStateDesc = `${team.code} → Temp AI`;
            } else if (params.teamHandling === "host") {
              team.isBot = false;
              team.controlMode = "host";
              teamStateDesc = `${team.code} → Host Control`;
            } else {
              team.isBot = false;
              team.controlMode = "human";
              teamStateDesc = `${team.code} → Vacant (purse & squad preserved)`;
            }
          }
        }

        appendAudit(
          room,
          params.action === "ban" ? "ban_participant" : "kick_participant",
          hostName,
          removed.name,
          `Active (${tid || "Spectator"})`,
          `${params.action.toUpperCase()} (${teamStateDesc})`,
          params.reason
        );
        addEvent(
          room,
          "participant_left",
          "Auctioneer",
          `${removed.name} was ${params.action === "ban" ? "BANNED" : "kicked"} from the room (${params.reason || "host decision"}). ${teamStateDesc}.`
        );
        emitRoom(room);
        if (room.status === "running" && params.teamHandling === "ai") scheduleBotTurn(room.code);
        return room;
      }
    }
  });
}

export async function manageTeamController(params: {
  code: string;
  actorId: string;
  teamId: string;
  controller?: TeamAssignmentType;
  allowAiTakeover?: boolean;
  allowHumanTakeover?: boolean;
  allowMultipleHumans?: boolean;
  maxHumans?: number;
  aiPersonality?: AIPersonality;
  aiDifficulty?: AIDifficulty;
  aiStrategy?: Partial<AIStrategyConfig>;
  reason?: string;
}): Promise<AuctionRoomState> {
  return withRoomLock(params.code.toUpperCase(), () => {
    const room = getRoom(params.code);
    if (!room) throw new Error("Room not found.");
    if (params.actorId !== room.hostParticipantId) {
      throw new Error("Only the Auctioneer can manage team controllers.");
    }
    const team = room.teams.find((t) => t.id === params.teamId);
    if (!team) throw new Error("Team not found.");

    const hostName =
      room.participants.find((p) => p.id === params.actorId)?.name || "Auctioneer";
    const prevMode = team.controlMode || (team.isBot ? "ai" : "human");

    if (typeof params.allowAiTakeover === "boolean") {
      team.allowAiTakeover = params.allowAiTakeover;
    }
    if (typeof params.allowHumanTakeover === "boolean") {
      team.allowHumanTakeover = params.allowHumanTakeover;
    }
    if (typeof params.allowMultipleHumans === "boolean") {
      team.allowMultipleHumans = params.allowMultipleHumans;
    }
    if (typeof params.maxHumans === "number") {
      team.maxHumans = Math.max(1, Math.min(10, Math.round(params.maxHumans)));
    }
    if (params.aiPersonality) {
      team.aiPersonality = params.aiPersonality;
    }
    if (params.aiPersonality || params.aiDifficulty || params.aiStrategy) {
      const nextPersonality = params.aiPersonality ?? team.aiPersonality;
      const nextDiff = params.aiDifficulty ?? team.aiStrategy?.difficulty ?? room.rules.aiDifficulty;
      team.aiStrategy = resolveAIStrategy(
        nextPersonality,
        { ...(team.aiStrategy || {}), ...(params.aiStrategy || {}), personality: nextPersonality, difficulty: nextDiff },
        nextDiff
      );
      if (params.aiDifficulty) {
        team.tempAiDifficulty = params.aiDifficulty;
      }
      if (!room.rules.aiStrategies) room.rules.aiStrategies = {};
      room.rules.aiStrategies[team.id] = team.aiStrategy;
    }

    if (params.controller) {
      const next = params.controller;
      // Preserve squad & purse 100%!
      if (next === "ai") {
        // Release human managers safely to spectator so human & AI never bid simultaneously
        for (const mid of team.managerIds) {
          const mp = room.participants.find((x) => x.id === mid);
          if (mp) {
            mp.teamId = null;
            if (mp.id !== room.hostParticipantId) mp.role = "spectator";
          }
        }
        team.managerIds = [];
        team.reservedForParticipantId = null;
        team.isBot = true;
        team.controlMode = "ai";
        if (room.status === "lobby") team.configuredController = "ai";
        if (!team.aiStrategy) {
          team.aiStrategy = resolveAIStrategy(
            team.aiPersonality,
            undefined,
            params.aiDifficulty ?? room.rules.aiDifficulty
          );
        }
      } else if (next === "open") {
        for (const mid of team.managerIds) {
          const mp = room.participants.find((x) => x.id === mid);
          if (mp) {
            mp.teamId = null;
            if (mp.id !== room.hostParticipantId) mp.role = "spectator";
          }
        }
        team.managerIds = [];
        team.reservedForParticipantId = null;
        team.isBot = false;
        team.controlMode = "open";
        if (room.status === "lobby") team.configuredController = "open";
      } else {
        // human
        team.isBot = false;
        team.controlMode = "human";
        team.tempAiDifficulty = null;
        if (room.status === "lobby") team.configuredController = "human";
      }

      appendAudit(
        room,
        "controller_changed",
        hostName,
        team.name,
        prevMode.toUpperCase(),
        next.toUpperCase(),
        params.reason || "Auctioneer updated team controller (purse & squad preserved)."
      );
      addEvent(
        room,
        "team_assigned",
        "Auctioneer",
        `${team.name} controller changed: ${prevMode.toUpperCase()} → ${next.toUpperCase()}. Squad & purse preserved.`
      );
    }

    emitRoom(room);
    if (room.status === "running" && team.isBot) scheduleBotTurn(room.code);
    return room;
  });
}
