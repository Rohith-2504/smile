import { Vector3 } from "three";

export type StageEnvironmentId = "room" | "cafe" | "garden" | "rainy" | "picnic";

export interface ObstacleBox {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CameraPreset {
  azimuthDeg: number;
  elevationDeg: number;
  upperAzimuthDeg: number;
  upperElevationDeg: number;
  desktopMargin: number;
  mobileMargin: number;
  upperMargin: number;
}

export interface PoseChoice {
  id: string;
  label: string;
  clip: string;
}

export interface EnvironmentStagingSpec {
  id: StageEnvironmentId;
  /** World-space standing anchor beside (never inside) furniture. */
  anchor: [number, number, number];
  /** Character facing yaw in radians (+Z = 0, + = rotated toward his left / camera left). */
  yaw: number;
  /** Measured floor / flagstone contact Y height under anchor. */
  floorY: number;
  /** Default ambient idle or casual stance clip suited to this space. */
  defaultPose: string;
  /** Curated poses appropriate to this environment's layout and furniture. */
  poses: PoseChoice[];
  camera: CameraPreset;
  /** Axis-aligned XZ bounding boxes of environment furniture/props for collision checks. */
  obstacles: ObstacleBox[];
}

export const CHARACTER_RADIUS_M = 0.28;

/**
 * Environment-aware character staging specs derived from the exact measured GLB and procedural
 * geometry bounds in environments.tsx (room.glb @ [0.42, -0.01, -1.75], Cafe @ [0,0,0], Garden @ [0,0,0]).
 */
export const ENVIRONMENT_STAGING: Record<StageEnvironmentId, EnvironmentStagingSpec> = {
  room: {
    id: "room",
    // Open rug area left of the coffee table and just forward of its footprint for the shorter bunny proportions.
    anchor: [-0.85, 0, 0.35],
    yaw: 0.22,
    floorY: 0,
    defaultPose: "idle_breath",
    poses: [
      { id: "idle_breath", label: "Relaxed stand", clip: "idle_breath" },
      { id: "idle_casual_forward", label: "Step casual", clip: "idle_casual_forward" },
      { id: "idle_pocket_one", label: "Hand in pocket", clip: "idle_pocket_one" },
      { id: "arms_crossed", label: "Arms crossed", clip: "arms_crossed" },
      { id: "adjust_glasses", label: "Adjust glasses", clip: "adjust_glasses" },
      { id: "sit", label: "Sit in armchair", clip: "sit" },
      { id: "lean", label: "Casual lean", clip: "lean" },
    ],
    camera: {
      azimuthDeg: 11,
      elevationDeg: 5,
      upperAzimuthDeg: 9,
      upperElevationDeg: 2,
      desktopMargin: 0.17,
      mobileMargin: 0.19,
      upperMargin: 0.09,
    },
    obstacles: [
      { id: "sofa", label: "Living room sofa", minX: -1.23, maxX: 1.80, minZ: -2.25, maxZ: -1.06 },
      { id: "coffee_table", label: "Coffee table", minX: 0.23, maxX: 1.39, minZ: -0.70, maxZ: 0.46 },
      { id: "side_shelf", label: "Side lamp & cabinet", minX: 1.56, maxX: 2.55, minZ: -2.30, maxZ: -1.55 },
    ],
  },
  cafe: {
    id: "cafe",
    // Standing naturally near the fluted marble espresso bar and right-center dining aisle, clear of both bistro tables
    anchor: [0.46, 0, -0.72],
    yaw: -0.24,
    floorY: 0,
    defaultPose: "idle_pocket_one",
    poses: [
      { id: "idle_pocket_one", label: "Hand in pocket", clip: "idle_pocket_one" },
      { id: "idle_casual_forward", label: "Casual stance", clip: "idle_casual_forward" },
      { id: "idle_breath", label: "Relaxed stand", clip: "idle_breath" },
      { id: "coffee_sip", label: "Coffee sip", clip: "coffee_sip" },
      { id: "adjust_glasses", label: "Adjust glasses", clip: "adjust_glasses" },
      { id: "arms_crossed", label: "Arms crossed", clip: "arms_crossed" },
      { id: "sit", label: "Sit & chill", clip: "sit" },
    ],
    camera: {
      azimuthDeg: -14,
      elevationDeg: 5.5,
      upperAzimuthDeg: -10,
      upperElevationDeg: 2.5,
      desktopMargin: 0.17,
      mobileMargin: 0.19,
      upperMargin: 0.09,
    },
    obstacles: [
      { id: "counter", label: "Espresso counter", minX: -2.05, maxX: 2.05, minZ: -2.72, maxZ: -1.78 },
      { id: "bistro_left", label: "Left bistro table", minX: -2.50, maxX: -1.42, minZ: -1.12, maxZ: -0.18 },
      { id: "bistro_right", label: "Right bistro table", minX: 1.42, maxX: 2.50, minZ: -1.12, maxZ: -0.18 },
    ],
  },
  garden: {
    id: "garden",
    // Standing directly on the sunlit slate flagstone courtyard path between the oak bench and walnut tree
    anchor: [-0.42, 0, -0.46],
    yaw: 0.18,
    floorY: 0,
    defaultPose: "idle_casual_forward",
    poses: [
      { id: "idle_casual_forward", label: "Pathway stance", clip: "idle_casual_forward" },
      { id: "idle_breath", label: "Relaxed stand", clip: "idle_breath" },
      { id: "look_around", label: "Take in view", clip: "look_around" },
      { id: "idle_pocket_one", label: "Hand in pocket", clip: "idle_pocket_one" },
      { id: "adjust_glasses", label: "Adjust glasses", clip: "adjust_glasses" },
      { id: "stretch", label: "Fresh stretch", clip: "stretch" },
      { id: "sit", label: "Rest in chair", clip: "sit" },
    ],
    camera: {
      azimuthDeg: 13,
      elevationDeg: 6,
      upperAzimuthDeg: 9,
      upperElevationDeg: 2,
      desktopMargin: 0.17,
      mobileMargin: 0.19,
      upperMargin: 0.09,
    },
    obstacles: [
      { id: "bench", label: "Garden bench", minX: -2.62, maxX: -1.06, minZ: -2.50, maxZ: -1.55 },
      { id: "lantern", label: "Garden lantern", minX: -1.24, maxX: -0.88, minZ: -2.38, maxZ: -2.02 },
      { id: "tree_trunk", label: "Walnut tree trunk", minX: 1.32, maxX: 2.15, minZ: -2.85, maxZ: -2.05 },
      { id: "fence", label: "Garden fence", minX: -6, maxX: 6, minZ: -4.4, maxZ: -3.75 },
    ],
  },
  rainy: {
    id: "rainy",
    // Positioned on dry textured flagstone clear of puddles, bench, and tree trunk in rainy monsoon garden
    anchor: [0.34, 0, -0.58],
    yaw: -0.18,
    floorY: 0,
    defaultPose: "idle_pocket_one",
    poses: [
      { id: "idle_pocket_one", label: "Hand in pocket", clip: "idle_pocket_one" },
      { id: "idle_breath", label: "Quiet stand", clip: "idle_breath" },
      { id: "look_around", label: "Watch rain", clip: "look_around" },
      { id: "adjust_glasses", label: "Adjust glasses", clip: "adjust_glasses" },
      { id: "arms_crossed", label: "Arms crossed", clip: "arms_crossed" },
      { id: "idle_casual_forward", label: "Step casual", clip: "idle_casual_forward" },
    ],
    camera: {
      azimuthDeg: -12,
      elevationDeg: 5.5,
      upperAzimuthDeg: -8,
      upperElevationDeg: 2,
      desktopMargin: 0.17,
      mobileMargin: 0.19,
      upperMargin: 0.09,
    },
    obstacles: [
      { id: "bench", label: "Garden bench", minX: -2.62, maxX: -1.06, minZ: -2.50, maxZ: -1.55 },
      { id: "lantern", label: "Garden lantern", minX: -1.24, maxX: -0.88, minZ: -2.38, maxZ: -2.02 },
      { id: "tree_trunk", label: "Walnut tree trunk", minX: 1.32, maxX: 2.15, minZ: -2.85, maxZ: -2.05 },
      { id: "fence", label: "Garden fence", minX: -6, maxX: 6, minZ: -4.4, maxZ: -3.75 },
    ],
  },
  picnic: {
    id: "picnic",
    // Stand on the grass just left of the blanket in the rendered photo (blanket x −1.1…0.93, z −1…1 in
    // web space). The picnic scene shows the character at 0.55 scale.
    anchor: [1.17, 0, 0.35],
    yaw: Math.PI,
    floorY: 0,
    defaultPose: "idle_breath",
    poses: [
      { id: "idle_breath", label: "Picnic pause", clip: "idle_breath" },
      { id: "idle_casual_forward", label: "Casual pose", clip: "idle_casual_forward" },
      { id: "look_around", label: "Look around", clip: "look_around" },
      { id: "wave", label: "Say hello", clip: "wave" },
      { id: "dance_groove", label: "Dance", clip: "dance_groove" },
    ],
    camera: {
      azimuthDeg: 180,
      elevationDeg: 5,
      upperAzimuthDeg: 180,
      upperElevationDeg: 2,
      desktopMargin: 0.18,
      mobileMargin: 0.2,
      upperMargin: 0.1,
    },
    obstacles: [],
  },
};

export interface ResolvedPlacement {
  position: [number, number, number];
  yaw: number;
  floorY: number;
  collided: string[];
  minClearance: number;
}

/** Distance from an XZ point to an axis-aligned obstacle box (negative if inside). */
export function clearanceToBox(x: number, z: number, b: ObstacleBox, radius = CHARACTER_RADIUS_M): number {
  const cx = Math.max(b.minX, Math.min(b.maxX, x));
  const cz = Math.max(b.minZ, Math.min(b.maxZ, z));
  const dx = x - cx;
  const dz = z - cz;
  if (dx === 0 && dz === 0) {
    // inside box: return negative penetration depth + radius
    const penX = Math.min(x - b.minX, b.maxX - x);
    const penZ = Math.min(z - b.minZ, b.maxZ - z);
    return -(Math.min(penX, penZ) + radius);
  }
  return Math.hypot(dx, dz) - radius;
}

/**
 * Resolves a collision-free, floor-grounded world position for the given environment.
 * If an anchor or override ever overlaps a furniture obstacle within `radius`, pushes out
 * cleanly along the shortest escape vector in XZ while keeping `y = floorY`.
 */
export function resolveEnvironmentPlacement(
  env: StageEnvironmentId,
  overrideXZ?: [number, number],
  radius = CHARACTER_RADIUS_M,
): ResolvedPlacement {
  const spec = ENVIRONMENT_STAGING[env] ?? ENVIRONMENT_STAGING.room;
  let x = overrideXZ ? overrideXZ[0] : spec.anchor[0];
  let z = overrideXZ ? overrideXZ[1] : spec.anchor[2];
  const collided: string[] = [];

  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    for (const b of spec.obstacles) {
      const clear = clearanceToBox(x, z, b, radius);
      if (clear < 0) {
        if (!collided.includes(b.id)) collided.push(b.id);
        const cx = Math.max(b.minX, Math.min(b.maxX, x));
        const cz = Math.max(b.minZ, Math.min(b.maxZ, z));
        const dx = x - cx;
        const dz = z - cz;
        const dist = Math.hypot(dx, dz);
        if (dist > 1e-5) {
          const push = radius + 0.04 - dist;
          if (push > 0) {
            x += (dx / dist) * push;
            z += (dz / dist) * push;
            pushed = true;
          }
        } else {
          // Deep inside obstacle: escape via nearest edge
          const left = Math.abs(x - b.minX);
          const right = Math.abs(b.maxX - x);
          const front = Math.abs(b.maxZ - z);
          const back = Math.abs(z - b.minZ);
          const m = Math.min(left, right, front, back);
          if (m === front) z = b.maxZ + radius + 0.04;
          else if (m === back) z = b.minZ - radius - 0.04;
          else if (m === right) x = b.maxX + radius + 0.04;
          else x = b.minX - radius - 0.04;
          pushed = true;
        }
      }
    }
    if (!pushed) break;
  }

  let minClearance = Infinity;
  for (const b of spec.obstacles) {
    minClearance = Math.min(minClearance, clearanceToBox(x, z, b, radius));
  }
  return {
    position: [x, spec.floorY, z],
    yaw: spec.yaw,
    floorY: spec.floorY,
    collided,
    minClearance: Number.isFinite(minClearance) ? minClearance : 1,
  };
}

/** Forward world unit vector of the character for a given yaw (default facing +Z). */
export function characterForward(yaw: number): Vector3 {
  return new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
}
