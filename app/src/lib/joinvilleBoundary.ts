import boundary from "@/lib/joinville-boundary.json";
import type { AlertLocation } from "@/types/alert";

const BOUNDARY_RING = boundary.features[0].geometry.coordinates[0] as [number, number][];

export const JOINVILLE_BOUNDARY_LAT_LNGS: [number, number][] = BOUNDARY_RING.map(([lng, lat]) => [lat, lng]);

export function isInsideJoinville({ lat, lng }: AlertLocation): boolean {
  let inside = false;
  for (let i = 0, j = BOUNDARY_RING.length - 1; i < BOUNDARY_RING.length; j = i++) {
    const [lngI, latI] = BOUNDARY_RING[i];
    const [lngJ, latJ] = BOUNDARY_RING[j];
    const crossesLatitude = latI > lat !== latJ > lat;
    if (crossesLatitude && lng < ((lngJ - lngI) * (lat - latI)) / (latJ - latI) + lngI) {
      inside = !inside;
    }
  }
  return inside;
}
