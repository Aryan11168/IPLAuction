"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";

export interface RepresentativeProps {
  offsetX: number;
  teamPrimaryColor: string;
  teamAccentColor: string;
  skinColor: string;
  hairColor: string;
  outfitStyle: "blazer" | "jersey";
  hairStyle: 0 | 1 | 2 | 3;
  isPaddleRaiser: boolean;
  isBidding: boolean;
  isCelebrating: boolean;
  isDisappointed: boolean;
  isFinalCall: boolean;
  isBattle: boolean;
  index: number;
  highDetail: boolean;
}

/**
 * Upgraded Articulated PBR Human Representative seated on a contoured executive chair.
 * Features sculpted head geometry (jaw/nose/ears/brows/eyes/irises), 4 distinct hairstyles,
 * tailored blazer+tie OR franchise jersey outfits, articulated arms/hands/fingers,
 * seated thighs/shins/shoes, and smooth natural animation states.
 */
export function DetailedRepresentative({
  offsetX,
  teamPrimaryColor,
  teamAccentColor,
  skinColor,
  hairColor,
  outfitStyle,
  hairStyle,
  isPaddleRaiser,
  isBidding,
  isCelebrating,
  isDisappointed,
  isFinalCall,
  isBattle,
  index,
  highDetail,
}: RepresentativeProps) {
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);

  const phaseOffset = index * 1.43;

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime + phaseOffset;
    const lerpSpeed = Math.min(1, delta * 8);

    // Torso: breathing + subtle lean forward during final call/battle + bounce when celebrating
    if (torsoRef.current) {
      const targetRotX = isFinalCall || isBattle
        ? 0.08 + Math.sin(t * 2.1) * 0.02
        : isDisappointed
        ? 0.14
        : isBidding && isPaddleRaiser
        ? -0.06
        : Math.sin(t * 1.4) * 0.018;
      const targetY = isCelebrating
        ? 0.8 + Math.abs(Math.sin(t * 7.2)) * 0.09
        : 0.78 + Math.sin(t * 1.8) * 0.009;
      torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, targetRotX, lerpSpeed);
      torsoRef.current.position.y = THREE.MathUtils.lerp(torsoRef.current.position.y, targetY, lerpSpeed);
    }

    // Head: natural looking toward auctioneer / subtle talking nods / disappointed shake
    if (headRef.current) {
      const targetYaw = isDisappointed
        ? Math.sin(t * 4.5) * 0.14
        : Math.sin(t * 0.65) * 0.15 + (index % 2 === 0 ? 0.06 : -0.06);
      const targetPitch = isDisappointed
        ? 0.16
        : isCelebrating
        ? -0.08
        : isFinalCall
        ? -0.04
        : Math.sin(t * 1.1) * 0.04;
      headRef.current.rotation.y = THREE.MathUtils.lerp(headRef.current.rotation.y, targetYaw, lerpSpeed);
      headRef.current.rotation.x = THREE.MathUtils.lerp(headRef.current.rotation.x, targetPitch, lerpSpeed);
    }

    // Right Arm: paddle raising, celebrating, clapping, or relaxed table rest
    if (rightArmRef.current) {
      const raiseTarget =
        isCelebrating
          ? -2.5 + Math.sin(t * 9.5) * 0.24
          : isBidding && isPaddleRaiser
          ? -2.18 + Math.sin(t * 5.0) * 0.05
          : isBattle
          ? -0.95 + Math.sin(t * 7.0) * 0.18
          : -0.58 + Math.sin(t * 1.3) * 0.03;
      rightArmRef.current.rotation.x = THREE.MathUtils.lerp(rightArmRef.current.rotation.x, raiseTarget, lerpSpeed);
      rightArmRef.current.rotation.z = THREE.MathUtils.lerp(
        rightArmRef.current.rotation.z,
        isCelebrating ? -0.22 : isBattle ? 0.28 : 0.06,
        lerpSpeed
      );
    }

    if (rightForearmRef.current) {
      const elbowTarget = isBidding && isPaddleRaiser ? -0.25 : isCelebrating ? -0.35 : isBattle ? -0.85 : -0.75;
      rightForearmRef.current.rotation.x = THREE.MathUtils.lerp(rightForearmRef.current.rotation.x, elbowTarget, lerpSpeed);
    }

    // Left Arm: celebrating raise, clapping during battle, or subtle talking gesture
    if (leftArmRef.current) {
      const leftTarget = isCelebrating
        ? -2.42 + Math.cos(t * 9.2) * 0.22
        : isBattle
        ? -0.95 + Math.cos(t * 7.0) * 0.18
        : -0.55 + Math.sin(t * 1.9 + 1.0) * 0.06;
      leftArmRef.current.rotation.x = THREE.MathUtils.lerp(leftArmRef.current.rotation.x, leftTarget, lerpSpeed);
      leftArmRef.current.rotation.z = THREE.MathUtils.lerp(
        leftArmRef.current.rotation.z,
        isCelebrating ? 0.22 : isBattle ? -0.28 : -0.06,
        lerpSpeed
      );
    }
  });

  const jacketColor = outfitStyle === "jersey" ? teamPrimaryColor : index % 2 === 0 ? "#182235" : "#1f2937";
  const shirtColor = outfitStyle === "jersey" ? teamAccentColor : "#f8fafc";

  return (
    <group position={[offsetX, 0, -0.76]}>
      {/* Contoured Executive Swivel Chair */}
      <group position={[0, 0, -0.06]}>
        {/* Chrome Base Star & Pole */}
        <mesh position={[0, 0.22, 0]}>
          <cylinderGeometry args={[0.032, 0.045, 0.42, 10]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.04, 0]}>
          <cylinderGeometry args={[0.22, 0.24, 0.04, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
        </mesh>
        {/* Padded Seat Cushion */}
        <RoundedBox args={[0.5, 0.08, 0.46]} radius={0.035} position={[0, 0.44, 0.02]}>
          <meshStandardMaterial color="#0f172a" roughness={0.62} />
        </RoundedBox>
        {/* Sculpted High Backrest */}
        <RoundedBox args={[0.48, 0.72, 0.08]} radius={0.035} position={[0, 0.84, -0.22]} rotation={[-0.08, 0, 0]}>
          <meshStandardMaterial color="#0f172a" roughness={0.55} />
        </RoundedBox>
        {/* Chair Accent Piping */}
        <mesh position={[0, 1.18, -0.24]}>
          <boxGeometry args={[0.44, 0.025, 0.09]} />
          <meshStandardMaterial color={teamPrimaryColor} emissive={teamPrimaryColor} emissiveIntensity={0.25} />
        </mesh>
      </group>

      {/* Seated Legs & Shoes */}
      {[-0.1, 0.1].map((lx) => (
        <group key={lx}>
          {/* Thigh */}
          <mesh position={[lx, 0.5, 0.12]} rotation={[Math.PI / 2, 0, 0]}>
            <capsuleGeometry args={[0.072, 0.26, 6, 10]} />
            <meshStandardMaterial color="#0f172a" roughness={0.7} />
          </mesh>
          {/* Shin */}
          <mesh position={[lx, 0.26, 0.29]}>
            <capsuleGeometry args={[0.056, 0.3, 6, 10]} />
            <meshStandardMaterial color="#0f172a" roughness={0.7} />
          </mesh>
          {/* Dress Shoe */}
          <RoundedBox args={[0.095, 0.065, 0.18]} radius={0.02} position={[lx, 0.04, 0.34]}>
            <meshStandardMaterial color="#1c1917" roughness={0.35} metalness={0.2} />
          </RoundedBox>
        </group>
      ))}

      {/* Articulated Upper Body */}
      <group ref={torsoRef} position={[0, 0.78, -0.06]}>
        {/* Sculpted Torso / Shoulders */}
        <RoundedBox args={[0.44, 0.56, 0.23]} radius={0.07} position={[0, 0.0, 0]} castShadow={highDetail}>
          <meshStandardMaterial color={jacketColor} roughness={outfitStyle === "jersey" ? 0.5 : 0.44} metalness={0.08} />
        </RoundedBox>

        {/* Blazer Lapels + Collared Shirt + Team Tie OR Jersey Stripes + Crest */}
        {outfitStyle === "blazer" ? (
          <>
            <mesh position={[0, 0.08, 0.118]}>
              <boxGeometry args={[0.13, 0.34, 0.015]} />
              <meshStandardMaterial color={shirtColor} roughness={0.5} />
            </mesh>
            {/* Team-colored Tie */}
            <mesh position={[0, 0.04, 0.126]}>
              <boxGeometry args={[0.042, 0.26, 0.014]} />
              <meshStandardMaterial color={teamPrimaryColor} roughness={0.35} />
            </mesh>
            {/* Pocket Square Accent */}
            <mesh position={[-0.12, 0.12, 0.122]}>
              <boxGeometry args={[0.055, 0.025, 0.01]} />
              <meshStandardMaterial color={teamAccentColor} />
            </mesh>
            {/* Subtle Gold Lapel Pin */}
            <mesh position={[0.1, 0.16, 0.124]}>
              <sphereGeometry args={[0.014, 8, 8]} />
              <meshStandardMaterial color="#f5b942" metalness={0.8} roughness={0.2} />
            </mesh>
          </>
        ) : (
          <>
            {/* Jersey Collar & Accent Shoulder Stripes */}
            <mesh position={[0, 0.25, 0.08]}>
              <cylinderGeometry args={[0.095, 0.11, 0.06, 14]} />
              <meshStandardMaterial color={teamAccentColor} roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.08, 0.122]}>
              <boxGeometry args={[0.38, 0.055, 0.012]} />
              <meshStandardMaterial color={teamAccentColor} roughness={0.4} />
            </mesh>
            {/* Chest Team Crest Badge */}
            <mesh position={[-0.11, 0.14, 0.126]}>
              <circleGeometry args={[0.036, 16]} />
              <meshStandardMaterial color="#f5b942" metalness={0.6} roughness={0.25} />
            </mesh>
          </>
        )}

        {/* Neck */}
        <mesh position={[0, 0.31, 0]}>
          <cylinderGeometry args={[0.056, 0.068, 0.1, 12]} />
          <meshStandardMaterial color={skinColor} roughness={0.55} />
        </mesh>

        {/* Sculpted Head with Face Features */}
        <group ref={headRef} position={[0, 0.45, 0.01]}>
          <mesh scale={[0.92, 1.08, 0.96]} castShadow={highDetail}>
            <sphereGeometry args={[0.142, 24, 24]} />
            <meshStandardMaterial color={skinColor} roughness={0.52} />
          </mesh>
          {/* Ears */}
          {[-0.132, 0.132].map((ex) => (
            <mesh key={ex} position={[ex, 0.0, -0.01]}>
              <sphereGeometry args={[0.025, 10, 10]} />
              <meshStandardMaterial color={skinColor} roughness={0.58} />
            </mesh>
          ))}
          {/* Nose Bridge */}
          <mesh position={[0, -0.006, 0.136]} rotation={[0.18, 0, 0]}>
            <coneGeometry args={[0.018, 0.052, 8]} />
            <meshStandardMaterial color={skinColor} roughness={0.55} />
          </mesh>
          {/* Eyes (Sclera + Dark Iris) & Brows */}
          {[-0.044, 0.044].map((ex) => (
            <group key={ex}>
              <mesh position={[ex, 0.028, 0.118]}>
                <sphereGeometry args={[0.016, 10, 10]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.2} />
              </mesh>
              <mesh position={[ex, 0.028, 0.131]}>
                <sphereGeometry args={[0.009, 8, 8]} />
                <meshStandardMaterial color="#0f172a" roughness={0.1} />
              </mesh>
              <mesh position={[ex, 0.056, 0.12]}>
                <boxGeometry args={[0.036, 0.009, 0.01]} />
                <meshStandardMaterial color={hairColor} roughness={0.8} />
              </mesh>
            </group>
          ))}
          {/* Mouth / subtle smile line */}
          <mesh position={[0, -0.055, 0.122]}>
            <boxGeometry args={[0.042, 0.008, 0.01]} />
            <meshStandardMaterial color="#9a5b52" roughness={0.6} />
          </mesh>

          {/* 4 Diverse Hairstyles */}
          {hairStyle === 0 && (
            <mesh position={[0, 0.058, -0.018]} scale={[0.96, 0.9, 1.0]}>
              <sphereGeometry args={[0.145, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
              <meshStandardMaterial color={hairColor} roughness={0.82} />
            </mesh>
          )}
          {hairStyle === 1 && (
            <group>
              <mesh position={[0, 0.068, -0.015]} scale={[0.97, 0.92, 1.02]}>
                <sphereGeometry args={[0.146, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
                <meshStandardMaterial color={hairColor} roughness={0.8} />
              </mesh>
              <mesh position={[0.03, 0.145, 0.04]} rotation={[0.1, 0, -0.22]}>
                <boxGeometry args={[0.12, 0.042, 0.1]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
            </group>
          )}
          {hairStyle === 2 && (
            <group>
              <mesh position={[0, 0.045, -0.035]} scale={[1.02, 1.0, 1.06]}>
                <sphereGeometry args={[0.15, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.65]} />
                <meshStandardMaterial color={hairColor} roughness={0.85} />
              </mesh>
              <mesh position={[0, 0.04, -0.14]}>
                <sphereGeometry args={[0.075, 14, 14]} />
                <meshStandardMaterial color={hairColor} roughness={0.85} />
              </mesh>
            </group>
          )}
          {hairStyle === 3 && (
            <mesh position={[0, 0.062, -0.012]} scale={[0.94, 0.86, 0.97]}>
              <sphereGeometry args={[0.143, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
              <meshStandardMaterial color={hairColor} roughness={0.88} />
            </mesh>
          )}
        </group>

        {/* Articulated Left Arm & Hand */}
        <group ref={leftArmRef} position={[-0.255, 0.2, 0.02]}>
          <mesh position={[0, -0.15, 0]}>
            <capsuleGeometry args={[0.052, 0.22, 6, 10]} />
            <meshStandardMaterial color={jacketColor} roughness={0.5} />
          </mesh>
          <mesh position={[0, -0.32, 0.05]} rotation={[0.35, 0, 0]}>
            <capsuleGeometry args={[0.044, 0.18, 6, 10]} />
            <meshStandardMaterial color={outfitStyle === "jersey" ? skinColor : jacketColor} roughness={0.52} />
          </mesh>
          {/* Sculpted Hand */}
          <mesh position={[0, -0.44, 0.1]}>
            <sphereGeometry args={[0.042, 10, 10]} />
            <meshStandardMaterial color={skinColor} roughness={0.55} />
          </mesh>
        </group>

        {/* Articulated Right Arm, Forearm, Hand & Branded Bidding Paddle */}
        <group ref={rightArmRef} position={[0.255, 0.2, 0.02]}>
          <mesh position={[0, -0.15, 0]}>
            <capsuleGeometry args={[0.052, 0.22, 6, 10]} />
            <meshStandardMaterial color={jacketColor} roughness={0.5} />
          </mesh>
          <group ref={rightForearmRef} position={[0, -0.28, 0.01]}>
            <mesh position={[0, -0.11, 0.02]}>
              <capsuleGeometry args={[0.044, 0.16, 6, 10]} />
              <meshStandardMaterial color={outfitStyle === "jersey" ? skinColor : jacketColor} roughness={0.52} />
            </mesh>
            {/* Sculpted Hand */}
            <mesh position={[0, -0.23, 0.04]}>
              <sphereGeometry args={[0.044, 12, 12]} />
              <meshStandardMaterial color={skinColor} roughness={0.54} />
            </mesh>
            {/* Branded Bidding Paddle (only held by designated raiser) */}
            {isPaddleRaiser && (
              <group position={[0, -0.26, 0.08]}>
                <mesh position={[0, -0.12, 0]}>
                  <cylinderGeometry args={[0.017, 0.02, 0.28, 10]} />
                  <meshStandardMaterial color="#e2e8f0" metalness={0.5} roughness={0.25} />
                </mesh>
                <mesh position={[0, -0.34, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.24, 0.24, 0.036, 28]} />
                  <meshStandardMaterial
                    color={isBidding ? "#f5b942" : teamPrimaryColor}
                    emissive={isBidding ? "#f5b942" : teamPrimaryColor}
                    emissiveIntensity={isBidding ? 0.95 : 0.2}
                    roughness={0.28}
                  />
                </mesh>
                <mesh position={[0, -0.34, 0.021]}>
                  <ringGeometry args={[0.2, 0.235, 28]} />
                  <meshStandardMaterial color="#ffffff" emissive="#fde68a" emissiveIntensity={isBidding ? 0.8 : 0.15} />
                </mesh>
              </group>
            )}
          </group>
        </group>
      </group>
    </group>
  );
}

/**
 * Upgraded Standing Auctioneer Character behind the podium with formal tuxedo,
 * sculpted face/eyes/hair, gesturing hand, and detailed turned-wood gavel.
 */
export function DetailedAuctioneer({
  phase,
  highDetail,
}: {
  phase: string;
  highDetail: boolean;
}) {
  const hammerRef = useRef<THREE.Group>(null);
  const leftHandRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const speed = Math.min(1, delta * 9);
    if (hammerRef.current) {
      let target = -0.32 + Math.sin(t * 1.9) * 0.06;
      if (phase === "sold") target = -1.18 + Math.max(0, Math.sin(t * 15)) * 1.38;
      else if (phase === "final_call") target = -0.92 + Math.sin(t * 7.0) * 0.22;
      else if (phase === "bidding") target = -0.62 + Math.sin(t * 4.2) * 0.14;
      else if (phase === "unsold") target = 0.24;
      hammerRef.current.rotation.x = THREE.MathUtils.lerp(hammerRef.current.rotation.x, target, speed);
    }
    if (leftHandRef.current) {
      const target = phase === "bidding" ? -0.95 + Math.sin(t * 3.5) * 0.18 : -0.35 + Math.sin(t * 1.5) * 0.05;
      leftHandRef.current.rotation.x = THREE.MathUtils.lerp(leftHandRef.current.rotation.x, target, speed);
    }
    if (headRef.current) {
      const look = phase === "opening" ? Math.sin(t * 0.9) * 0.18 : Math.sin(t * 1.3) * 0.34;
      headRef.current.rotation.y = THREE.MathUtils.lerp(headRef.current.rotation.y, look, speed);
    }
  });

  return (
    <group position={[0, 0, -0.38]}>
      {/* Tailored Suit Torso */}
      <RoundedBox args={[0.52, 0.72, 0.28]} radius={0.07} position={[0, 1.52, 0]} castShadow={highDetail}>
        <meshStandardMaterial color="#0f172a" roughness={0.38} metalness={0.1} />
      </RoundedBox>
      <mesh position={[0, 1.58, 0.142]}>
        <boxGeometry args={[0.14, 0.36, 0.016]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.45} />
      </mesh>
      <mesh position={[0, 1.54, 0.15]}>
        <boxGeometry args={[0.052, 0.32, 0.014]} />
        <meshStandardMaterial color="#f5b942" metalness={0.4} roughness={0.3} />
      </mesh>
      {/* Neck */}
      <mesh position={[0, 1.9, 0]}>
        <cylinderGeometry args={[0.062, 0.075, 0.12, 12]} />
        <meshStandardMaterial color="#e6b88a" roughness={0.5} />
      </mesh>
      {/* Sculpted Head */}
      <group ref={headRef} position={[0, 2.06, 0.01]}>
        <mesh scale={[0.92, 1.08, 0.96]} castShadow={highDetail}>
          <sphereGeometry args={[0.168, 24, 24]} />
          <meshStandardMaterial color="#e6b88a" roughness={0.5} />
        </mesh>
        {[-0.052, 0.052].map((ex) => (
          <group key={ex}>
            <mesh position={[ex, 0.032, 0.14]}>
              <sphereGeometry args={[0.018, 10, 10]} />
              <meshStandardMaterial color="#f8fafc" />
            </mesh>
            <mesh position={[ex, 0.032, 0.155]}>
              <sphereGeometry args={[0.01, 8, 8]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.068, -0.02]}>
          <sphereGeometry args={[0.174, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
          <meshStandardMaterial color="#1f2937" roughness={0.8} />
        </mesh>
      </group>

      {/* Left Acknowledging Arm */}
      <group ref={leftHandRef} position={[-0.31, 1.72, 0.06]}>
        <mesh position={[0, -0.22, 0.06]}>
          <capsuleGeometry args={[0.058, 0.34, 6, 10]} />
          <meshStandardMaterial color="#0f172a" roughness={0.42} />
        </mesh>
        <mesh position={[0, -0.44, 0.1]}>
          <sphereGeometry args={[0.048, 10, 10]} />
          <meshStandardMaterial color="#e6b88a" roughness={0.52} />
        </mesh>
      </group>

      {/* Right Hammer Arm & Turned-Wood Gavel */}
      <group ref={hammerRef} position={[0.31, 1.72, 0.08]}>
        <mesh position={[0, -0.22, 0.06]}>
          <capsuleGeometry args={[0.058, 0.34, 6, 10]} />
          <meshStandardMaterial color="#0f172a" roughness={0.42} />
        </mesh>
        <mesh position={[0, -0.44, 0.1]}>
          <sphereGeometry args={[0.048, 10, 10]} />
          <meshStandardMaterial color="#e6b88a" roughness={0.52} />
        </mesh>
        <group position={[0, -0.46, 0.22]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.026, 0.028, 0.38, 12]} />
            <meshStandardMaterial color="#78350f" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.2]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.08, 0.08, 0.22, 18]} />
            <meshStandardMaterial color="#d97706" metalness={0.3} roughness={0.32} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
