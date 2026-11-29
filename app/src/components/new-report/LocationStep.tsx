import { useEffect, useState } from "react";
import L from "leaflet";
import { Marker } from "react-leaflet";
import { BaseMap } from "@/components/map/BaseMap";
import { RecenterMap } from "@/components/map/RecenterMap";
import { AreaGradientCircle } from "@/components/map/AreaGradientCircle";
import { createDraggablePinIcon } from "@/components/map/alertIcon";
import { useGeolocation } from "@/hooks/useGeolocation";
import { JOINVILLE_CENTER } from "@/lib/constants";
import { isInsideJoinville } from "@/lib/joinvilleBoundary";
import { getSeverityInfo } from "@/lib/severity";
import type { AlertLocation, Severity } from "@/types/alert";

interface LocationStepProps {
  location: AlertLocation | null;
  severity: Severity | null;
  onChangeLocation: (location: AlertLocation) => void;
}

const pinIcon = createDraggablePinIcon();
const DEFAULT_PREVIEW_SEVERITY: Severity = "MODERATE";

export function LocationStep({ location, severity, onChangeLocation }: LocationStepProps) {
  const { position, loading, error } = useGeolocation(location === null);
  const [rejectedOutside, setRejectedOutside] = useState(false);
  const positionInside = position !== null && isInsideJoinville(position);

  useEffect(() => {
    if (position && positionInside && location === null) {
      onChangeLocation(position);
    }
  }, [position, positionInside, location, onChangeLocation]);

  function handleChangeLocation(next: AlertLocation): boolean {
    if (!isInsideJoinville(next)) {
      setRejectedOutside(true);
      return false;
    }
    setRejectedOutside(false);
    onChangeLocation(next);
    return true;
  }

  const pin = location ?? (positionInside ? position : null);
  const outsideMessage =
    rejectedOutside || (position !== null && !positionInside && location === null)
      ? "Só é possível reportar alagamentos dentro de Joinville. Escolha um ponto fora da área escurecida do mapa."
      : null;
  const previewSeverity = getSeverityInfo(severity ?? DEFAULT_PREVIEW_SEVERITY);

  return (
    <div className="flex h-full flex-col">
      <p className={outsideMessage ? "px-4 pb-3 text-sm text-destructive" : "px-4 pb-3 text-sm text-muted-foreground"}>
        {outsideMessage}
        {!outsideMessage && loading && "Obtendo sua localização..."}
        {!outsideMessage && !loading && error && error}
        {!outsideMessage && !loading && !error && "Arraste o marcador para ajustar o ponto exato do alagamento."}
      </p>
      <div
        className="h-72 w-full overflow-hidden"
        data-vaul-no-drag
        onPointerDown={(event) => event.stopPropagation()}
      >
        <BaseMap
          center={pin ?? JOINVILLE_CENTER}
          zoom={17}
          className="h-full w-full"
          onMapClick={handleChangeLocation}
        >
          {pin && <RecenterMap location={pin} />}
          {pin && (
            <AreaGradientCircle
              center={pin}
              color="var(--color-primary)"
              radiusMeters={previewSeverity.areaRadiusMeters}
            />
          )}
          {pin && (
            <Marker
              position={[pin.lat, pin.lng]}
              icon={pinIcon}
              draggable
              eventHandlers={{
                dragend: (event) => {
                  const marker: L.Marker = event.target;
                  const latLng = marker.getLatLng();
                  if (!handleChangeLocation({ lat: latLng.lat, lng: latLng.lng })) {
                    marker.setLatLng([pin.lat, pin.lng]);
                  }
                },
              }}
            />
          )}
        </BaseMap>
      </div>
    </div>
  );
}
