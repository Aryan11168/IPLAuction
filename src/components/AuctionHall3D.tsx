"use client";

import React, { Component, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { Camera, Layers, Volume2, VolumeX } from "lucide-react";
import { DetailedAuctioneer, DetailedRepresentative } from "@/components/HumanCharacter3D";
import { crowdAudio } from "@/lib/audio/crowd-audio";
import { cn, formatINR } from "@/lib/format";
import { computePlayerRarity, DEFAULT_RARITY_CONFIG } from "@/lib/rarity";
import { useSettingsStore, type GraphicsPreset } from "@/lib/settings/theme-store";
import type { AuctionRoomState, Player, TeamState } from "@/lib/types";

export type CameraMode =
  | "auto"
  | "wide"
  | "auctioneer"
  | "overhead"
  | "side"
  | "my_team"
  | "free";

export type GraphicsQuality = "high" | "medium" | "low";

interface AuctionHall3DProps {
  room: AuctionRoomState;
  currentPlayer: Player | null;
  leadingTeam: TeamState | null;
  myTeamId: string | null;
  secondsLeft: number;
  isFullscreen?: boolean;
}

class WebGLErrorBoundary extends Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

const SKIN_TONES = ["#f2c9a0", "#d9a06c", "#9e6238", "#e6b88a", "#c08552"];
const HAIR_COLORS = ["#1e1b18", "#3b2a1e", "#0f172a", "#4a3728", "#2d241e"];

function getTableTransform(index: number, total = 10): { pos: [number, number, number]; rotY: number } {
  const row = index < 5 ? 0 : 1;
  const col = index < 5 ? index : index - 5;
  const countInRow = row === 0 ? 5 : Math.max(1, total - 5);
  const spread = row === 0 ? Math.PI * 0.68 : Math.PI * 0.8;
  const radius = row === 0 ? 8.2 : 12.1;
  const t = countInRow === 1 ? 0.5 : col / (countInRow - 1);
  const angle = -spread / 2 + t * spread;
  const x = Math.sin(angle) * radius;
  const z = Math.cos(angle) * radius - 1.4;
  const rotY = angle + Math.PI;
  return { pos: [x, 0, z], rotY };
}

/**
 * Generates a crisp high-resolution CanvasTexture for the main stage LED screen
 * so it NEVER renders as an empty purple rectangle and works from every angle!
 */
function useLedScreenTexture(params: {
  player: Player | null;
  leadingTeam: TeamState | null;
  phase: string;
  currentBid: number;
  secondsLeft: number;
  rarityLabel: string;
  rarityHex: string;
  introActive?: boolean;
  roomName?: string;
  teamCount?: number;
  playerCount?: number;
}) {
  const {
    player,
    leadingTeam,
    phase,
    currentBid,
    secondsLeft,
    rarityLabel,
    rarityHex,
    introActive,
    roomName,
    teamCount,
    playerCount,
  } = params;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textureRef = useRef<THREE.CanvasTexture | null>(null);
  const imgCacheRef = useRef<{ url: string; img: HTMLImageElement } | null>(null);

  if (!canvasRef.current && typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 460;
    canvasRef.current = c;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textureRef.current = tex;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const tex = textureRef.current;
    if (!canvas || !tex) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const paint = (portrait?: HTMLImageElement | null) => {
      // Rich broadcast gradient background
      const bg = ctx.createLinearGradient(0, 0, 1024, 460);
      bg.addColorStop(0, "#0b1736");
      bg.addColorStop(0.5, "#11224d");
      bg.addColorStop(1, "#1e1b4b");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1024, 460);

      // Subtle studio light rays
      const rad = ctx.createRadialGradient(512, 80, 30, 512, 230, 560);
      rad.addColorStop(0, `${rarityHex}44`);
      rad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, 1024, 460);

      // Border frame
      ctx.strokeStyle = phase === "final_call" ? "#f43f5e" : phase === "sold" ? "#10b981" : rarityHex;
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, 1008, 444);

      // Top bar
      ctx.fillStyle = "rgba(6,11,24,0.75)";
      ctx.fillRect(14, 14, 996, 62);
      ctx.fillStyle = "#f5b942";
      ctx.font = "900 26px system-ui, sans-serif";
      ctx.fillText("AUCTION ARENA  •  LIVE STAGE", 40, 55);

      // Status / Timer pill on right
      const timerTxt =
        phase === "final_call"
          ? `FINAL CALL ${secondsLeft}s`
          : phase === "sold"
          ? "SOLD!"
          : phase === "unsold"
          ? "UNSOLD"
          : `${secondsLeft}s`;
      ctx.fillStyle = phase === "final_call" ? "#e11d48" : phase === "sold" ? "#059669" : "#f5b942";
      ctx.fillRect(745, 22, 250, 46);
      ctx.fillStyle = phase === "final_call" || phase === "sold" ? "#ffffff" : "#060b18";
      ctx.font = "900 24px monospace";
      ctx.textAlign = "center";
      ctx.fillText(timerTxt, 870, 54);
      ctx.textAlign = "left";

      if (introActive) {
        ctx.fillStyle = "rgba(198,244,50,0.14)";
        ctx.fillRect(46, 102, 932, 318);
        ctx.strokeStyle = "#C6F432";
        ctx.lineWidth = 4;
        ctx.strokeRect(46, 102, 932, 318);

        ctx.textAlign = "center";
        ctx.fillStyle = "#C6F432";
        ctx.font = "900 28px system-ui, sans-serif";
        ctx.fillText("OPENING CEREMONY", 512, 168);

        ctx.fillStyle = "#ffffff";
        ctx.font = "900 64px system-ui, sans-serif";
        ctx.fillText(`${teamCount ?? 0} teams · ${playerCount ?? 0} players`, 512, 260);

        ctx.fillStyle = "#cbd5e1";
        ctx.font = "700 32px system-ui, sans-serif";
        ctx.fillText(roomName || "Auction Arena", 512, 332);

        ctx.fillStyle = "#C6F432";
        ctx.font = "800 22px system-ui, sans-serif";
        ctx.fillText(`First player on the block in ${secondsLeft}s`, 512, 386);
        ctx.textAlign = "left";
      } else if (player) {
        // Portrait frame
        ctx.fillStyle = "#0b1326";
        ctx.fillRect(46, 108, 210, 260);
        if (portrait && portrait.naturalWidth > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(46, 108, 210, 260);
          ctx.clip();
          const scale = Math.max(210 / portrait.naturalWidth, 260 / portrait.naturalHeight);
          const w = portrait.naturalWidth * scale;
          const h = portrait.naturalHeight * scale;
          ctx.drawImage(portrait, 46 + (210 - w) / 2, 108, w, h);
          ctx.restore();
        } else {
          ctx.fillStyle = "#334155";
          ctx.font = "900 72px system-ui, sans-serif";
          ctx.textAlign = "center";
          const initials = player.fullName.split(" ").map((s) => s[0]).slice(0, 2).join("");
          ctx.fillText(initials, 151, 260);
          ctx.textAlign = "left";
        }
        ctx.strokeStyle = rarityHex;
        ctx.lineWidth = 5;
        ctx.strokeRect(46, 108, 210, 260);

        // Rarity pill
        ctx.fillStyle = rarityHex;
        ctx.fillRect(288, 110, 175, 34);
        ctx.fillStyle = "#060b18";
        ctx.font = "900 18px system-ui, sans-serif";
        ctx.fillText(rarityLabel, 304, 134);

        // Player name & metadata
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 50px system-ui, sans-serif";
        ctx.fillText(player.fullName.slice(0, 22), 288, 200);

        ctx.fillStyle = "#cbd5e1";
        ctx.font = "700 24px system-ui, sans-serif";
        ctx.fillText(`${player.country}  •  ${player.primaryRole}`, 288, 240);

        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 18px system-ui, sans-serif";
        ctx.fillText(player.careerSummary.slice(0, 62), 288, 278);

        // Giant bid readout strip
        ctx.fillStyle = "rgba(6,11,24,0.82)";
        ctx.fillRect(288, 304, 690, 96);
        ctx.strokeStyle = "#f5b942";
        ctx.lineWidth = 2;
        ctx.strokeRect(288, 304, 690, 96);

        ctx.fillStyle = "#94a3b8";
        ctx.font = "700 18px system-ui, sans-serif";
        ctx.fillText(
          leadingTeam
            ? phase === "sold"
              ? `SOLD TO ${leadingTeam.name.toUpperCase()}`
              : `LEADING: ${leadingTeam.name.toUpperCase()}`
            : `OPENING BASE PRICE`,
          312,
          336
        );
        ctx.fillStyle = "#fde047";
        ctx.font = "900 46px system-ui, sans-serif";
        ctx.fillText(formatINR(currentBid), 312, 386);
      } else {
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "900 44px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("WELCOME TO AUCTION ARENA", 512, 245);
        ctx.textAlign = "left";
      }

      tex.needsUpdate = true;
    };

    if (player?.playerImage) {
      if (imgCacheRef.current?.url === player.playerImage) {
        paint(imgCacheRef.current.img);
      } else {
        paint(null);
        const im = new Image();
        im.crossOrigin = "anonymous";
        im.onload = () => {
          imgCacheRef.current = { url: player.playerImage!, img: im };
          paint(im);
        };
        im.src = player.playerImage;
      }
    } else {
      paint(null);
    }
  }, [player, leadingTeam, phase, currentBid, secondsLeft, rarityLabel, rarityHex, introActive, roomName, teamCount, playerCount]);

  return textureRef.current;
}

/**
 * Generates a crisp front-table plaque texture (Team Code + Name + Purse)
 */
function useTablePlaqueTexture(team: TeamState) {
  const texRef = useRef<THREE.CanvasTexture | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  if (!canvasRef.current && typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 140;
    canvasRef.current = c;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    texRef.current = t;
  }

  useEffect(() => {
    const c = canvasRef.current;
    const tex = texRef.current;
    if (!c || !tex) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 512, 140);
    grad.addColorStop(0, team.primaryColor);
    grad.addColorStop(1, "#0f172a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 140);
    ctx.strokeStyle = team.accentColor;
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 504, 132);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 44px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(team.code, 256, 62);
    ctx.fillStyle = "#fde047";
    ctx.font = "800 30px system-ui, sans-serif";
    ctx.fillText(formatINR(team.remainingPurse), 256, 108);
    tex.needsUpdate = true;
  }, [team.code, team.primaryColor, team.accentColor, team.remainingPurse]);

  useEffect(() => {
    return () => {
      texRef.current?.dispose();
    };
  }, []);

  return texRef.current;
}

/**
 * Pure WebGL floating bid pill (ZERO Drei <Html> DOM portals).
 * Eliminates React 19 removeChild unmount races and never overlaps HTML HUD bars.
 */
function BidBadgeSprite({
  visible,
  text,
}: {
  visible: boolean;
  text: string;
}) {
  const texRef = useRef<THREE.CanvasTexture | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  if (!canvasRef.current && typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    canvasRef.current = c;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    texRef.current = t;
  }

  useEffect(() => {
    const c = canvasRef.current;
    const tex = texRef.current;
    if (!c || !tex) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, 512, 128);
    ctx.fillStyle = "#f5b942";
    ctx.beginPath();
    ctx.roundRect(14, 14, 484, 100, 50);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 44px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 66);
    tex.needsUpdate = true;
  }, [text]);

  useEffect(() => {
    return () => {
      texRef.current?.dispose();
    };
  }, []);

  if (!visible || !texRef.current) return null;
  return (
    <sprite position={[0, 2.35, 0]} scale={[2.35, 0.58, 1]}>
      <spriteMaterial map={texRef.current} transparent depthTest={false} />
    </sprite>
  );
}

function FranchiseTable({
  team,
  index,
  total,
  repsCount,
  isLeading,
  isWinner,
  isDisappointed,
  isBattle,
  isFinalCall,
  currentBid,
  highDetail,
}: {
  team: TeamState;
  index: number;
  total: number;
  repsCount: number;
  isLeading: boolean;
  isWinner: boolean;
  isDisappointed: boolean;
  isBattle: boolean;
  isFinalCall: boolean;
  currentBid: number;
  highDetail: boolean;
}) {
  const { pos, rotY } = useMemo(() => getTableTransform(index, total), [index, total]);
  const plaqueTex = useTablePlaqueTexture(team);
  const offsets = useMemo(() => {
    const n = Math.min(4, Math.max(3, repsCount));
    if (n === 4) return [-0.98, -0.33, 0.33, 0.98];
    return [-0.82, 0, 0.82];
  }, [repsCount]);

  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      {/* Overhead Table Spotlight (Medium/High) */}
      {highDetail && (
        <pointLight
          position={[0, 3.3, -0.4]}
          intensity={isLeading || isWinner ? 4.5 : 1.8}
          distance={7}
          color={isLeading || isWinner ? "#fff7d6" : "#e2e8f0"}
        />
      )}

      {/* Sleek Table Top */}
      <RoundedBox args={[3.0, 0.14, 1.2]} radius={0.05} position={[0, 0.78, 0]} castShadow={highDetail} receiveShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.25} metalness={0.55} />
      </RoundedBox>
      {/* Front Modesty Panel with Team Plaque Texture */}
      <mesh position={[0, 0.38, 0.08]} castShadow={highDetail} receiveShadow>
        <boxGeometry args={[2.86, 0.76, 1.0]} />
        <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.35} />
      </mesh>
      {plaqueTex && (
        <mesh position={[0, 0.4, 0.59]}>
          <planeGeometry args={[2.5, 0.68]} />
          <meshStandardMaterial map={plaqueTex} emissive={team.primaryColor} emissiveIntensity={isLeading || isWinner ? 0.35 : 0.12} />
        </mesh>
      )}
      {/* Glowing LED Edge Strip */}
      <mesh position={[0, 0.86, 0.6]}>
        <boxGeometry args={[2.95, 0.05, 0.05]} />
        <meshStandardMaterial
          color={isLeading || isWinner ? "#fde047" : team.primaryColor}
          emissive={isLeading || isWinner ? "#f5b942" : team.primaryColor}
          emissiveIntensity={isWinner ? 1.8 : isLeading ? 1.4 : 0.65}
        />
      </mesh>

      {/* Pure WebGL Bid Pill (never overlaps HTML HUD & zero portal removeChild errors) */}
      <BidBadgeSprite
        visible={isLeading || isWinner}
        text={`${isWinner ? "SOLD! " : ""}${team.code} ${formatINR(currentBid)}`}
      />

      {/* Upgraded Articulated PBR Human Representatives */}
      {offsets.map((ox, i) => (
        <DetailedRepresentative
          key={i}
          offsetX={ox}
          teamPrimaryColor={team.primaryColor}
          teamAccentColor={team.accentColor}
          skinColor={SKIN_TONES[(index + i) % SKIN_TONES.length]}
          hairColor={HAIR_COLORS[(index * 2 + i) % HAIR_COLORS.length]}
          outfitStyle={i % 2 === 0 ? "blazer" : "jersey"}
          hairStyle={((index + i) % 4) as 0 | 1 | 2 | 3}
          isPaddleRaiser={i === 1}
          isBidding={isLeading}
          isCelebrating={isWinner}
          isDisappointed={isDisappointed}
          isFinalCall={isFinalCall}
          isBattle={isBattle}
          index={index * 4 + i}
          highDetail={highDetail}
        />
      ))}
    </group>
  );
}

const CROWD_SHIRT_COLORS = [
  "#38bdf8", "#f59e0b", "#a855f7", "#ef4444", "#10b981",
  "#e2e8f0", "#ec4899", "#6366f1", "#14b8a6", "#f97316",
  "#cbd5e1", "#eab308", "#3b82f6", "#8b5cf6",
];

/**
 * Multi-Row Context-Aware Animated Audience (~168 spectators across 4 tiers:
 * back lower row, back upper row, elevated balcony, and left/right side wings).
 * Rendered via 4 GPU InstancedMeshes with per-instance clothing/skin colors
 * and randomized phase offsets so spectators react organically.
 */
function InstancedAudience({
  animate,
  phase,
  isBattle,
  quality,
}: {
  animate: boolean;
  phase: string;
  isBattle: boolean;
  quality: GraphicsPreset;
}) {
  const torsoRef = useRef<THREE.InstancedMesh | null>(null);
  const headRef = useRef<THREE.InstancedMesh | null>(null);
  const leftArmRef = useRef<THREE.InstancedMesh | null>(null);
  const rightArmRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const seats = useMemo(() => {
    const all: Array<{
      x: number;
      y: number;
      z: number;
      rotY: number;
      scaleY: number;
      phaseOffset: number;
      shirt: string;
      skin: string;
    }> = [];

    // Tier 1 & 2: Back curved rows behind franchise tables (44 + 44)
    for (let row = 0; row < 2; row++) {
      const n = 44;
      const r = row === 0 ? 15.8 : 17.6;
      const y = row === 0 ? 1.45 : 2.65;
      for (let i = 0; i < n; i++) {
        const angle = -Math.PI * 0.48 + (i / (n - 1)) * Math.PI * 0.96;
        all.push({
          x: Math.sin(angle) * r,
          y,
          z: Math.cos(angle) * r - 1.5,
          rotY: angle + Math.PI,
          scaleY: 0.9 + ((i * 7 + row * 3) % 5) * 0.04,
          phaseOffset: (i * 1.7 + row * 4.3) % (Math.PI * 2),
          shirt: CROWD_SHIRT_COLORS[(i * 3 + row * 5) % CROWD_SHIRT_COLORS.length],
          skin: SKIN_TONES[(i + row * 2) % SKIN_TONES.length],
        });
      }
    }

    // Tier 3: Elevated background balcony (48)
    for (let i = 0; i < 48; i++) {
      const angle = -Math.PI * 0.5 + (i / 47) * Math.PI;
      all.push({
        x: Math.sin(angle) * 19.6,
        y: 4.15,
        z: Math.cos(angle) * 19.6 - 1.5,
        rotY: angle + Math.PI,
        scaleY: 0.92 + ((i * 5) % 4) * 0.04,
        phaseOffset: (i * 2.1) % (Math.PI * 2),
        shirt: CROWD_SHIRT_COLORS[(i * 5 + 2) % CROWD_SHIRT_COLORS.length],
        skin: SKIN_TONES[(i * 3) % SKIN_TONES.length],
      });
    }

    // Tier 4: Left & Right side wing seating framing the stage (16 + 16)
    for (const side of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 8; i++) {
          const z = -1.5 - i * 1.05;
          const x = side * (11.5 + row * 1.6);
          const y = 1.4 + row * 1.1;
          all.push({
            x,
            y,
            z,
            rotY: side < 0 ? Math.PI * 0.48 : -Math.PI * 0.48,
            scaleY: 0.92 + ((i + row) % 4) * 0.04,
            phaseOffset: (i * 1.9 + row * 3.1 + side) % (Math.PI * 2),
            shirt: CROWD_SHIRT_COLORS[(i * 2 + row * 4 + (side > 0 ? 3 : 0)) % CROWD_SHIRT_COLORS.length],
            skin: SKIN_TONES[(i + row) % SKIN_TONES.length],
          });
        }
      }
    }

    if (quality === "ultra") return all;
    if (quality === "high") return all.slice(0, 128);
    return all.slice(0, 84);
  }, [quality]);

  // Apply initial per-instance colors once
  useEffect(() => {
    const color = new THREE.Color();
    seats.forEach((s, i) => {
      color.set(s.shirt);
      torsoRef.current?.setColorAt(i, color);
      leftArmRef.current?.setColorAt(i, color);
      rightArmRef.current?.setColorAt(i, color);
      color.set(s.skin);
      headRef.current?.setColorAt(i, color);
    });
    if (torsoRef.current?.instanceColor) torsoRef.current.instanceColor.needsUpdate = true;
    if (headRef.current?.instanceColor) headRef.current.instanceColor.needsUpdate = true;
    if (leftArmRef.current?.instanceColor) leftArmRef.current.instanceColor.needsUpdate = true;
    if (rightArmRef.current?.instanceColor) rightArmRef.current.instanceColor.needsUpdate = true;
  }, [seats]);

  useFrame((state) => {
    if (!torsoRef.current || !headRef.current || !leftArmRef.current || !rightArmRef.current) return;
    const t = animate ? state.clock.elapsedTime : 0;

    const isSold = phase === "sold";
    const isFinal = phase === "final_call";
    const isBidding = phase === "bidding";

    for (let i = 0; i < seats.length; i++) {
      const s = seats[i];
      const pt = t + s.phaseOffset;

      let bounce = Math.sin(pt * 1.5) * 0.015;
      let armRaise = 0.25;
      let armSwing = 0;
      let headNod = Math.sin(pt * 0.9) * 0.04;

      if (isSold) {
        bounce = Math.abs(Math.sin(pt * 6.5)) * 0.22;
        armRaise = -2.35 + Math.sin(pt * 8.5) * 0.35;
        armSwing = Math.cos(pt * 7) * 0.16;
      } else if (isBattle) {
        bounce = Math.abs(Math.sin(pt * 4.5)) * 0.09;
        armRaise = i % 3 === 0 ? -1.9 + Math.sin(pt * 8) * 0.25 : -0.9 + Math.sin(pt * 6) * 0.2;
        armSwing = Math.sin(pt * 8) * 0.12;
      } else if (isFinal) {
        bounce = 0.02;
        armRaise = 0.35;
        headNod = 0.09;
      } else if (isBidding) {
        bounce = Math.sin(pt * 2.8) * 0.035;
        armRaise = i % 4 === 0 ? -1.15 + Math.sin(pt * 5) * 0.2 : 0.25;
      }

      // Torso
      dummy.position.set(s.x, s.y + bounce, s.z);
      dummy.rotation.set(headNod * 0.4, s.rotY, 0);
      dummy.scale.set(1, s.scaleY, 1);
      dummy.updateMatrix();
      torsoRef.current.setMatrixAt(i, dummy.matrix);

      // Head
      dummy.position.set(s.x, s.y + 0.46 * s.scaleY + bounce, s.z);
      dummy.rotation.set(headNod, s.rotY + Math.sin(pt * 0.6) * 0.14, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      headRef.current.setMatrixAt(i, dummy.matrix);

      // Left & Right Arms
      const cosR = Math.cos(s.rotY);
      const sinR = Math.sin(s.rotY);
      dummy.position.set(s.x - cosR * 0.22, s.y + 0.14 + bounce, s.z + sinR * 0.22);
      dummy.rotation.set(armRaise, s.rotY, armSwing);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      leftArmRef.current.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x + cosR * 0.22, s.y + 0.14 + bounce, s.z - sinR * 0.22);
      dummy.rotation.set(armRaise, s.rotY, -armSwing);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rightArmRef.current.setMatrixAt(i, dummy.matrix);
    }

    torsoRef.current.instanceMatrix.needsUpdate = true;
    headRef.current.instanceMatrix.needsUpdate = true;
    leftArmRef.current.instanceMatrix.needsUpdate = true;
    rightArmRef.current.instanceMatrix.needsUpdate = true;
  });

  const riserBlocks = useMemo(() => {
    const blocks: Array<{ pos: [number, number, number]; rotY: number; h: number }> = [];
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI * 0.48 + (i / 15) * Math.PI * 0.96;
      blocks.push({ pos: [Math.sin(a) * 16.0, 0.4, Math.cos(a) * 16.0 - 1.5], rotY: a, h: 0.8 });
      blocks.push({ pos: [Math.sin(a) * 17.8, 1.0, Math.cos(a) * 17.8 - 1.5], rotY: a, h: 2.0 });
      blocks.push({ pos: [Math.sin(a) * 19.7, 1.75, Math.cos(a) * 19.7 - 1.5], rotY: a, h: 3.5 });
    }
    return blocks;
  }, []);

  return (
    <group>
      {/* Multi-tier stepped curved risers behind the franchise tables */}
      {riserBlocks.map((b, idx) => (
        <mesh key={idx} position={b.pos} rotation={[0, b.rotY, 0]}>
          <boxGeometry args={[3.55, b.h, 1.9]} />
          <meshStandardMaterial color={b.h > 2.5 ? "#121d36" : b.h > 1 ? "#16223e" : "#1e2e52"} roughness={0.78} />
        </mesh>
      ))}
      {/* Left & Right Side Wing Risers */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 11.5, 0.45, -5.2]}>
            <boxGeometry args={[1.6, 0.9, 9.6]} />
            <meshStandardMaterial color="#1a2947" roughness={0.76} />
          </mesh>
          <mesh position={[side * 13.1, 1.0, -5.2]}>
            <boxGeometry args={[1.6, 2.0, 9.6]} />
            <meshStandardMaterial color="#15223d" roughness={0.78} />
          </mesh>
        </group>
      ))}

      {/* 4 GPU-Instanced Audience Meshes (only 4 draw calls for up to 168 spectators!) */}
      <instancedMesh ref={torsoRef} args={[undefined, undefined, seats.length]}>
        <boxGeometry args={[0.34, 0.52, 0.2]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={headRef} args={[undefined, undefined, seats.length]}>
        <sphereGeometry args={[0.145, 10, 10]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={leftArmRef} args={[undefined, undefined, seats.length]}>
        <capsuleGeometry args={[0.048, 0.28, 4, 6]} />
        <meshStandardMaterial roughness={0.72} />
      </instancedMesh>
      <instancedMesh ref={rightArmRef} args={[undefined, undefined, seats.length]}>
        <capsuleGeometry args={[0.048, 0.28, 4, 6]} />
        <meshStandardMaterial roughness={0.72} />
      </instancedMesh>
    </group>
  );
}

function AuctioneerStage({
  phase,
  player,
  leadingTeam,
  currentBid,
  secondsLeft,
  rarityLabel,
  rarityHex,
  highDetail,
  introActive,
  roomName,
  teamCount,
  playerCount,
}: {
  phase: string;
  player: Player | null;
  leadingTeam: TeamState | null;
  currentBid: number;
  secondsLeft: number;
  rarityLabel: string;
  rarityHex: string;
  highDetail: boolean;
  introActive?: boolean;
  roomName?: string;
  teamCount?: number;
  playerCount?: number;
}) {
  const screenTex = useLedScreenTexture({
    player,
    leadingTeam,
    phase,
    currentBid,
    secondsLeft,
    rarityLabel,
    rarityHex,
    introActive,
    roomName,
    teamCount,
    playerCount,
  });

  const stageAccent =
    phase === "final_call" ? "#f43f5e" : phase === "sold" ? "#10b981" : rarityHex;

  return (
    <group position={[0, 0, -6.2]}>
      {/* Raised Circular Stage Platform */}
      <mesh position={[0, 0.24, 0]} receiveShadow>
        <cylinderGeometry args={[6.0, 6.4, 0.48, 64]} />
        <meshStandardMaterial color="#182544" roughness={0.28} metalness={0.5} />
      </mesh>
      {/* Glowing Stage Perimeter Ring */}
      <mesh position={[0, 0.49, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[5.72, 5.95, 64]} />
        <meshStandardMaterial color={stageAccent} emissive={stageAccent} emissiveIntensity={1.6} />
      </mesh>

      {/* Main Stage LED Screen Frame + Live CanvasTexture */}
      <RoundedBox args={[11.2, 5.15, 0.35]} radius={0.14} position={[0, 3.3, -2.5]} castShadow={highDetail}>
        <meshStandardMaterial color="#0b1326" roughness={0.25} metalness={0.7} />
      </RoundedBox>
      <mesh position={[0, 3.3, -2.31]}>
        <planeGeometry args={[10.6, 4.75]} />
        {screenTex ? (
          <meshStandardMaterial map={screenTex} emissiveMap={screenTex} emissive="#ffffff" emissiveIntensity={0.62} roughness={0.25} />
        ) : (
          <meshStandardMaterial color="#11224d" />
        )}
      </mesh>

      {/* Decorative Side LED Wing Pillars */}
      {[-6.6, 6.6].map((x) => (
        <group key={x} position={[x, 3.1, -1.8]}>
          <RoundedBox args={[1.1, 5.2, 0.28]} radius={0.08}>
            <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.3} />
          </RoundedBox>
          <mesh position={[0, 0, 0.16]}>
            <boxGeometry args={[0.16, 4.7, 0.04]} />
            <meshStandardMaterial
              color={x < 0 ? "#38bdf8" : "#f5b942"}
              emissive={x < 0 ? "#38bdf8" : "#f5b942"}
              emissiveIntensity={1.5}
            />
          </mesh>
        </group>
      ))}

      {/* Overhead Stage Lighting Truss Rig */}
      <mesh position={[0, 6.7, -1.6]}>
        <boxGeometry args={[14.5, 0.32, 0.45]} />
        <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.25} />
      </mesh>
      {[-5, -2.5, 0, 2.5, 5].map((lx) => (
        <mesh key={lx} position={[lx, 6.45, -1.6]}>
          <cylinderGeometry args={[0.16, 0.22, 0.22, 12]} />
          <meshStandardMaterial color="#ffffff" emissive="#fef3c7" emissiveIntensity={2.2} />
        </mesh>
      ))}

      {/* Auctioneer Podium & Character */}
      <group position={[0, 0.48, 1.0]}>
        <RoundedBox args={[1.55, 1.2, 0.88]} radius={0.06} position={[0, 0.6, 0]} castShadow={highDetail}>
          <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.5} />
        </RoundedBox>
        {/* Gold Podium Trim */}
        <mesh position={[0, 1.21, 0.04]}>
          <boxGeometry args={[1.66, 0.08, 0.96]} />
          <meshStandardMaterial color="#f5b942" metalness={0.75} roughness={0.2} emissive="#f5b942" emissiveIntensity={0.2} />
        </mesh>
        <mesh position={[0, 0.6, 0.45]}>
          <boxGeometry args={[0.9, 0.08, 0.02]} />
          <meshStandardMaterial color="#f5b942" emissive="#f5b942" emissiveIntensity={0.9} />
        </mesh>

        {/* Upgraded Articulated Standing Auctioneer */}
        <DetailedAuctioneer phase={phase} highDetail={highDetail} />
      </group>
    </group>
  );
}

function CameraDirector({
  cameraMode,
  phase,
  leadingTeam,
  myTeamId,
  teams,
}: {
  cameraMode: CameraMode;
  phase: string;
  leadingTeam: TeamState | null;
  myTeamId: string | null;
  teams: TeamState[];
}) {
  const { camera } = useThree();
  const targetPos = useRef(new THREE.Vector3(0, 8.2, 22.0));
  const lookTarget = useRef(new THREE.Vector3(0, 2.2, -3.5));
  const curLook = useRef(new THREE.Vector3(0, 2.2, -3.5));

  useFrame(() => {
    if (cameraMode === "free") return;

    if (cameraMode === "wide") {
      targetPos.current.set(0, 10.8, 27.5);
      lookTarget.current.set(0, 1.8, -2.5);
    } else if (cameraMode === "auctioneer") {
      targetPos.current.set(0, 3.2, -0.6);
      lookTarget.current.set(0, 2.6, -7.2);
    } else if (cameraMode === "overhead") {
      targetPos.current.set(0, 27, 4.5);
      lookTarget.current.set(0, 0, 1);
    } else if (cameraMode === "side") {
      targetPos.current.set(17.5, 5.8, 3.5);
      lookTarget.current.set(0, 2.0, -2.5);
    } else if (cameraMode === "my_team" && myTeamId) {
      const idx = teams.findIndex((t) => t.id === myTeamId);
      if (idx >= 0) {
        const { pos } = getTableTransform(idx, teams.length);
        targetPos.current.set(pos[0] * 0.65, 2.9, pos[2] - 3.9);
        lookTarget.current.set(pos[0], 1.25, pos[2]);
      }
    } else {
      if (phase === "sold" && leadingTeam) {
        const idx = teams.findIndex((t) => t.id === leadingTeam.id);
        if (idx >= 0) {
          const { pos } = getTableTransform(idx, teams.length);
          targetPos.current.set(pos[0] * 0.6, 2.7, pos[2] - 3.8);
          lookTarget.current.set(pos[0], 1.4, pos[2]);
        }
      } else if (phase === "final_call") {
        targetPos.current.set(1.0, 3.0, -0.2);
        lookTarget.current.set(0, 2.5, -7.2);
      } else if (phase === "bidding" && leadingTeam) {
        const idx = teams.findIndex((t) => t.id === leadingTeam.id);
        if (idx >= 0) {
          const { pos } = getTableTransform(idx, teams.length);
          targetPos.current.set(pos[0] * 0.56, 3.7, pos[2] - 4.4);
          lookTarget.current.set(pos[0], 1.4, pos[2]);
        }
      } else if (phase === "opening") {
        targetPos.current.set(0, 3.8, 3.2);
        lookTarget.current.set(0, 3.0, -7.6);
      } else {
        targetPos.current.set(0, 8.2, 22.0);
        lookTarget.current.set(0, 2.2, -3.5);
      }
    }

    camera.position.lerp(targetPos.current, 0.05);
    curLook.current.lerp(lookTarget.current, 0.06);
    camera.lookAt(curLook.current);
  });

  return null;
}

function PerfTracker({ onSample }: { onSample: (fps: number) => void }) {
  const frames = useRef(0);
  const last = useRef(performance.now());
  useFrame(() => {
    frames.current += 1;
    const now = performance.now();
    if (now - last.current >= 700) {
      onSample(Math.round((frames.current * 1000) / (now - last.current)));
      frames.current = 0;
      last.current = now;
    }
  });
  return null;
}

export const AuctionHall3D = React.memo(function AuctionHall3D({
  room,
  currentPlayer,
  leadingTeam,
  myTeamId,
  secondsLeft,
  isFullscreen = false,
}: AuctionHall3DProps) {
  const [cameraMode, setCameraMode] = useState<CameraMode>("auto");
  const [fps, setFps] = useState<number>(60);
  const [crowdMuted, setCrowdMuted] = useState(false);
  const [crowdVolume, setCrowdVolume] = useState(0.5);
  const graphics = useSettingsStore((s) => s.graphics);
  const setGraphicsPreset = useSettingsStore((s) => s.setGraphicsPreset);
  const quality = graphics.preset;

  const introActive = room.status === "intro";
  const phase = introActive ? "intro" : room.activeLot?.phase || "idle";
  const currentBid = room.activeLot?.currentBid || 0;
  const bidCount = room.activeLot?.bids.filter((b) => !b.undone).length || 0;
  const isBattle = phase === "bidding" && bidCount >= 4;
  const crowdAllowed = room.rules.crowdAmbienceEnabled !== false;
  const prevBidVerRef = useRef<number>(-1);
  const prevPhaseRef = useRef<string>("idle");

  // Configure crowd audio & dispose cleanly on unmount
  useEffect(() => {
    crowdAudio.configure(crowdAllowed && !crowdMuted, crowdVolume);
  }, [crowdAllowed, crowdMuted, crowdVolume]);

  useEffect(() => {
    return () => {
      crowdAudio.dispose();
    };
  }, []);

  // Context-aware crowd audio reactions strictly synchronized with confirmed server events
  useEffect(() => {
    if (!crowdAllowed || crowdMuted) return;
    const bidVer = room.activeLot?.bidVersion ?? -1;
    const prevPhase = prevPhaseRef.current;
    const prevBidVer = prevBidVerRef.current;

    if (phase === "sold" && prevPhase !== "sold") {
      const highProfile = Boolean(currentPlayer?.marquee || currentBid >= (room.rules.startingPurse * 0.08));
      crowdAudio.playSoldCelebration(highProfile);
    } else if (phase === "unsold" && prevPhase !== "unsold") {
      crowdAudio.playUnsoldReaction();
    } else if (phase === "final_call" && prevPhase !== "final_call") {
      crowdAudio.playFinalCallHush();
    } else if (phase === "opening" && prevPhase !== "opening") {
      crowdAudio.setMood("calm");
    } else if (phase === "bidding" && bidVer > prevBidVer && prevBidVer >= 0) {
      const lastInc = room.activeLot?.bids[0]?.increment || 0;
      if (lastInc >= 5_000_000) crowdAudio.playMajorJumpReaction();
      else if (bidCount >= 4) crowdAudio.playBattleReaction();
      else crowdAudio.playNormalBidReaction();
    }

    prevPhaseRef.current = phase;
    prevBidVerRef.current = bidVer;
  }, [phase, room.activeLot?.bidVersion, room.activeLot?.bids, bidCount, currentBid, currentPlayer?.marquee, room.rules.startingPurse, crowdAllowed, crowdMuted]);
  const rarityInfo = currentPlayer
    ? computePlayerRarity(currentPlayer, room.rules.rarityConfig || DEFAULT_RARITY_CONFIG)
    : null;

  const dpr = Math.max(0.6, Math.min(2, graphics.renderScale));
  const highDetail = quality === "ultra" || quality === "high";
  const showAudience = quality !== "low" && quality !== "potato";

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden bg-[#0f1b33] shadow-2xl",
        isFullscreen
          ? "h-full rounded-none border-0"
          : "rounded-3xl border border-white/15"
      )}
      style={{ contain: "layout paint" }}
    >
      {/* Top Camera & Graphics Toolbar */}
      <div className="absolute top-3 inset-x-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="flex flex-wrap gap-1 pointer-events-auto bg-slate-950/80 backdrop-blur-md border border-slate-700/80 rounded-xl p-1">
          {(
            [
              ["auto", "Auto Cam"],
              ["wide", "Wide"],
              ["auctioneer", "Auctioneer"],
              ["overhead", "Overhead"],
              ["side", "Side"],
              ["free", "Free Orbit"],
            ] as Array<[CameraMode, string]>
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setCameraMode(k)}
              className={cn(
                "px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer",
                cameraMode === k
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-200 hover:text-white"
              )}
            >
              {k === "auto" && <Camera className="w-3 h-3" />}
              <span>{lbl}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 pointer-events-auto bg-slate-950/80 backdrop-blur-md border border-slate-700/80 rounded-xl p-1">
          {crowdAllowed && (
            <div className="flex items-center gap-1 pr-1.5 border-r border-slate-700/80">
              <button
                type="button"
                onClick={() => setCrowdMuted((m) => !m)}
                aria-label={crowdMuted ? "Unmute crowd audio" : "Mute crowd audio"}
                className={cn(
                  "p-1 rounded text-[10px] cursor-pointer",
                  crowdMuted ? "text-slate-500 hover:text-white" : "text-emerald-300"
                )}
              >
                {crowdMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={crowdMuted ? 0 : crowdVolume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setCrowdVolume(v);
                  if (v > 0 && crowdMuted) setCrowdMuted(false);
                }}
                aria-label="Crowd audio volume"
                className="w-12 accent-emerald-400 h-1"
              />
            </div>
          )}
          <Layers className="w-3 h-3 text-slate-400 ml-0.5" />
          {(["ultra", "high", "medium", "low", "potato"] as GraphicsPreset[]).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setGraphicsPreset(q)}
              className={cn(
                "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase cursor-pointer",
                quality === q ? "bg-sky-500 text-slate-950" : "text-slate-300"
              )}
            >
              {q === "potato" ? "POT" : q}
            </button>
          ))}
          {graphics.showPerfMonitor && (
            <span className="ml-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px] font-bold tabular-nums">
              {fps} FPS
            </span>
          )}
        </div>
      </div>

      {/* Bottom Broadcast HUD Pill (Always razor-sharp from every camera angle) */}
      <div className="absolute bottom-3 inset-x-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto rounded-xl bg-[#080C17]/90 backdrop-blur-md border border-white/15 px-3 py-1.5 text-xs flex items-center gap-2">
          {introActive ? (
            <>
              <span className="font-black text-[#C6F432] uppercase tracking-wider">Opening Ceremony</span>
              <span className="text-slate-400">•</span>
              <span className="font-bold text-white">{room.teams.length} teams · {room.queuePlayerIds.length} players</span>
            </>
          ) : currentPlayer ? (
            <>
              {leadingTeam && (
                <span className="font-black text-[#C6F432] uppercase tracking-wider">
                  {leadingTeam.code} / {phase === "sold" ? "SOLD" : "LEADS"}
                </span>
              )}
              <span className="font-black text-white">{currentPlayer.fullName}</span>
              <span className="text-[#C6F432] font-black tabular-nums">{formatINR(currentBid)}</span>
            </>
          ) : (
            <span className="text-slate-300">Auction Hall Ready</span>
          )}
        </div>
        <div
          className={cn(
            "pointer-events-auto rounded-xl px-3 py-1.5 font-mono font-black text-sm tabular-nums border",
            introActive
              ? "bg-[#080C17]/90 text-[#C6F432] border-[#C6F432]/50"
              : phase === "final_call"
              ? "bg-rose-600 text-white border-rose-300 animate-pulse"
              : phase === "sold"
              ? "bg-emerald-600 text-white border-emerald-300"
              : phase === "unsold"
              ? "bg-rose-900 text-rose-100 border-rose-400"
              : "bg-[#080C17]/90 text-[#C6F432] border-white/15"
          )}
        >
          {introActive
            ? `${secondsLeft}s`
            : phase === "final_call"
            ? `FINAL CALL ${secondsLeft}s`
            : phase === "sold"
            ? "SOLD!"
            : phase === "unsold"
            ? "UNSOLD"
            : `${secondsLeft}s`}
        </div>
      </div>

      <WebGLErrorBoundary
        fallback={
          <div className={cn("flex items-center justify-center p-8 text-center text-sm text-slate-200", isFullscreen ? "h-full" : "h-[460px]")}>
            WebGL 3D rendering is unavailable. Switch back to 2D Stage above — all live bidding controls remain active.
          </div>
        }
      >
        <div className={cn("w-full", isFullscreen ? "h-full" : "h-[480px] sm:h-[540px]")}>
          <Canvas
            dpr={dpr}
            shadows={graphics.shadows}
            camera={{ position: [0, 10.2, 26.5], fov: 45 }}
            gl={{ antialias: graphics.antialias, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.28 }}
          >
            {graphics.showPerfMonitor && <PerfTracker onSample={setFps} />}
            <color attach="background" args={["#0f1b33"]} />
            <fog attach="fog" args={["#0f1b33", 28, 62]} />

            {/* Multi-Layer Broadcast Studio Lighting (Bright, clear, balanced!) */}
            <hemisphereLight args={["#dbeafe", "#1e293b", quality === "low" ? 1.45 : 1.15]} />
            <ambientLight intensity={quality === "low" ? 0.8 : 0.45} />
            <directionalLight
              position={[0, 16, 12]}
              intensity={1.35}
              color="#fffaf0"
              castShadow={highDetail}
            />
            <spotLight
              position={[0, 15, -3]}
              angle={0.7}
              penumbra={0.6}
              intensity={3.2}
              color="#ffffff"
              castShadow={highDetail}
            />
            <pointLight position={[-12, 7, -4]} intensity={2.4} distance={30} color="#38bdf8" />
            <pointLight position={[12, 7, -4]} intensity={2.4} distance={30} color="#a855f7" />
            <pointLight position={[0, 5, 11]} intensity={1.8} distance={28} color="#fde68a" />

            {/* Glossy Studio Floor + Gold/Cyan Ring Inlays */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
              <circleGeometry args={[32, 64]} />
              <meshStandardMaterial color="#13203b" roughness={0.3} metalness={0.4} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, -1.4]}>
              <ringGeometry args={[10.0, 10.12, 64]} />
              <meshStandardMaterial color="#f5b942" emissive="#f5b942" emissiveIntensity={0.6} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, -1.4]}>
              <ringGeometry args={[14.0, 14.12, 64]} />
              <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.5} />
            </mesh>

            {/* Architectural Hall Perimeter Walls & Lighting Ribs */}
            <mesh position={[0, 6, 0]}>
              <cylinderGeometry args={[22, 22, 12, 48, 1, true]} />
              <meshStandardMaterial color="#142240" side={THREE.BackSide} roughness={0.85} />
            </mesh>

            {/* Multi-Row Context-Aware Animated Audience (Medium, High & Ultra) */}
            {showAudience && (
              <InstancedAudience
                animate={graphics.crowdAnimation}
                phase={phase}
                isBattle={isBattle}
                quality={quality}
              />
            )}

            {/* Main Stage, LED Screen, Trusses & Animated Auctioneer */}
            <AuctioneerStage
              phase={phase}
              player={currentPlayer}
              leadingTeam={leadingTeam}
              currentBid={currentBid}
              secondsLeft={secondsLeft}
              rarityLabel={rarityInfo?.label || "NORMAL"}
              rarityHex={rarityInfo?.hex || "#f5b942"}
              highDetail={highDetail}
              introActive={introActive}
              roomName={room.name}
              teamCount={room.teams.length}
              playerCount={room.queuePlayerIds.length}
            />

            {/* Participating Franchise Bidding Stations + Upgraded Articulated PBR Representatives */}
            {room.teams.map((t, idx) => (
              <FranchiseTable
                key={t.id}
                team={t}
                index={idx}
                total={room.teams.length}
                repsCount={room.rules.repsPerTeam || 3}
                isLeading={leadingTeam?.id === t.id && phase !== "sold" && phase !== "unsold"}
                isWinner={leadingTeam?.id === t.id && phase === "sold"}
                isDisappointed={phase === "sold" && Boolean(leadingTeam) && leadingTeam?.id !== t.id}
                isBattle={isBattle}
                isFinalCall={phase === "final_call"}
                currentBid={currentBid}
                highDetail={highDetail}
              />
            ))}

            <CameraDirector
              cameraMode={cameraMode}
              phase={phase}
              leadingTeam={leadingTeam}
              myTeamId={myTeamId}
              teams={room.teams}
            />
            {cameraMode === "free" && (
              <OrbitControls maxPolarAngle={Math.PI / 2 - 0.08} minDistance={4} maxDistance={30} />
            )}
          </Canvas>
        </div>
      </WebGLErrorBoundary>
    </div>
  );
});
