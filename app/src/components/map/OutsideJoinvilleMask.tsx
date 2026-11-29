import { Polygon } from "react-leaflet";
import { JOINVILLE_BOUNDARY_LAT_LNGS } from "@/lib/joinvilleBoundary";

const WORLD_RING: [number, number][] = [
  [-90, -180],
  [-90, 180],
  [90, 180],
  [90, -180],
];

const MASK_POSITIONS = [WORLD_RING, JOINVILLE_BOUNDARY_LAT_LNGS];

export function OutsideJoinvilleMask() {
  return (
    <Polygon
      positions={MASK_POSITIONS}
      interactive={false}
      pathOptions={{
        color: "#0b1c30",
        weight: 2,
        opacity: 0.55,
        fillColor: "#0b1c30",
        fillOpacity: 0.35,
      }}
    />
  );
}
