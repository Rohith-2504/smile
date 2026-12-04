import { Vector3 } from "three";

// Kept apart from staging.ts on purpose: staging is imported by the main site bundle, and a runtime "three"
// import there would pull all of three.js into the first download instead of the lazily loaded 3D chunk.
/** Forward world unit vector of the character for a given yaw (default facing +Z). */
export function characterForward(yaw: number): Vector3 {
  return new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
}
