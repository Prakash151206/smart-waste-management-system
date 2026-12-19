import { useState } from "react";
import { divIcon } from "leaflet";
import { Marker, Popup } from "react-leaflet";
import { ADDON_FLAGS } from "../flags";

const locationPinIcon = divIcon({
  className: "",
  html: '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="42" viewBox="0 0 24 28" aria-hidden="true"><path fill="#dc2626" stroke="#fff" stroke-width="1.5" d="M12 27S2 16.8 2 10.5a10 10 0 1 1 20 0C22 16.8 12 27 12 27Z"/><circle cx="12" cy="10.5" r="3.5" fill="#fff"/></svg>',
  iconSize: [36, 42],
  iconAnchor: [18, 42],
  popupAnchor: [0, -38]
});

export function LocationPinMarker({ point }: { point: [number, number] }) {
  if (!ADDON_FLAGS.locationPin) return null;
  return (
    <Marker position={point} icon={locationPinIcon} title="Your pickup location">
      <Popup>
        <p className="font-semibold text-forest">Your pickup location</p>
        <p className="mt-1 text-xs text-slate-600">This pin marks the selected collection point.</p>
      </Popup>
    </Marker>
  );
}

export function LocationPinControls({
  point,
  area,
  onPick
}: {
  point: [number, number] | null;
  area: string;
  onPick: (latitude: number, longitude: number) => void;
}) {
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");

  if (!ADDON_FLAGS.locationPin) return null;

  function useCurrentLocation() {
    setError("");
    if (!navigator.geolocation) {
      setError("Your browser does not support location access.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        onPick(Number(coords.latitude.toFixed(6)), Number(coords.longitude.toFixed(6)));
      },
      (reason) => {
        setLocating(false);
        setError(
          reason.code === reason.PERMISSION_DENIED
            ? "Location access was denied. Allow it in your browser settings or drop the pin manually."
            : reason.code === reason.TIMEOUT
              ? "Finding your location timed out. Try again or drop the pin manually."
              : "Your location is unavailable. Try again or drop the pin manually."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-950/10 bg-white p-3">
      <div className="flex items-start gap-2">
        <svg className="mt-0.5 h-5 w-5 shrink-0 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
        <div aria-live="polite">
          <p className="text-sm font-semibold text-forest">Your pickup location</p>
          <p className="text-sm text-slate-600">
            Service area: {area.trim() || "Enter the area above"}
          </p>
          <p className="text-xs text-slate-500">
            {point
              ? `Pin: ${point[0].toFixed(6)}, ${point[1].toFixed(6)}`
              : "Drop a pin on the map or use your current location."}
          </p>
        </div>
      </div>
      <button className="button-secondary flex items-center gap-2 px-3 py-2 text-sm" type="button" onClick={useCurrentLocation} disabled={locating}>
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2" />
          <path strokeLinecap="round" d="M12 2v3m0 14v3M2 12h3m14 0h3" />
        </svg>
        {locating ? "Finding location…" : "Use my location"}
      </button>
      {error && <p className="w-full text-sm text-red-800" role="alert">{error}</p>}
    </div>
  );
}
