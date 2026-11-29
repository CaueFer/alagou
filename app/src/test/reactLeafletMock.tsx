import type { ReactNode } from "react";
import { vi } from "vitest";

type Handlers = Record<string, (event?: unknown) => void>;

export const fakeMap = {
  flyTo: vi.fn(),
  getZoom: vi.fn(() => 14),
};

export const mapEvents: Handlers[] = [];

export const dragTarget = {
  lat: -26.31,
  lng: -48.86,
  setLatLng: vi.fn(),
};

export function MapContainer({ children }: { children?: ReactNode }) {
  return <div data-testid="map">{children}</div>;
}

export function TileLayer({ url }: { url: string }) {
  return <div data-testid="tile-layer" data-url={url} />;
}

export function Marker({
  position,
  eventHandlers,
}: {
  position: [number, number];
  eventHandlers?: Handlers;
}) {
  return (
    <div data-testid="marker" data-position={position.join(",")}>
      <button type="button" onClick={() => eventHandlers?.click?.()}>
        marker-click
      </button>
      <button
        type="button"
        onClick={() =>
          eventHandlers?.dragend?.({
            target: {
              getLatLng: () => ({ lat: dragTarget.lat, lng: dragTarget.lng }),
              setLatLng: dragTarget.setLatLng,
            },
          })
        }
      >
        marker-drag
      </button>
    </div>
  );
}

export function Circle({ radius }: { radius: number }) {
  return <div data-testid="circle" data-radius={radius} />;
}

export function Polygon({ eventHandlers }: { eventHandlers?: Handlers }) {
  return (
    <button type="button" data-testid="polygon" onClick={() => eventHandlers?.click?.()}>
      polygon
    </button>
  );
}

export function useMap() {
  return fakeMap;
}

export function useMapEvents(handlers: Handlers) {
  mapEvents.push(handlers);
  return fakeMap;
}
