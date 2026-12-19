import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { useEffect, useRef, useState } from "react";
import { ADDON_FLAGS } from "../flags";

const INDIA_CENTER = { lat: 22.9734, lng: 78.6569 };
const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();

type GoogleMapLibraries = {
  Map: typeof google.maps.Map;
  Marker: typeof google.maps.Marker;
};

let librariesPromise: Promise<GoogleMapLibraries> | undefined;

function loadGoogleMaps() {
  if (!apiKey) {
    return Promise.reject(new Error("Google Maps API key is not configured."));
  }
  if (!librariesPromise) {
    setOptions({ key: apiKey, v: "weekly" });
    librariesPromise = Promise.all([importLibrary("maps"), importLibrary("marker")]).then(([maps, markers]) => ({
      Map: maps.Map,
      Marker: markers.Marker
    }));
  }
  return librariesPromise;
}

export function GoogleIndiaMap({ point, onPick }: { point: [number, number] | null; onPick: (lat: number, lng: number) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const onPickRef = useRef(onPick);
  const [libraries, setLibraries] = useState<GoogleMapLibraries | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    if (!containerRef.current) return;
    let active = true;
    let clickListener: google.maps.MapsEventListener | undefined;

    void loadGoogleMaps()
      .then((loadedLibraries) => {
        if (!active || !containerRef.current) return;
        const center = point ? { lat: point[0], lng: point[1] } : INDIA_CENTER;
        const map = new loadedLibraries.Map(containerRef.current, {
          center,
          zoom: point ? 13 : 5,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          gestureHandling: "cooperative"
        });
        mapRef.current = map;
        setLibraries(loadedLibraries);
        clickListener = map.addListener("click", (event: google.maps.MapMouseEvent) => {
          const location = event.latLng?.toJSON();
          if (location) onPickRef.current(location.lat, location.lng);
        });
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : "Google Maps could not be loaded.");
        }
      });

    return () => {
      active = false;
      clickListener?.remove();
      markerRef.current?.setMap(null);
      markerRef.current = null;
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !libraries) return;
    if (!point) {
      markerRef.current?.setMap(null);
      markerRef.current = null;
      map.setCenter(INDIA_CENTER);
      map.setZoom(5);
      return;
    }

    const position = { lat: point[0], lng: point[1] };
    map.setCenter(position);
    map.setZoom(13);
    if (markerRef.current) {
      markerRef.current.setPosition(position);
    } else {
      markerRef.current = new libraries.Marker({ map, position, title: ADDON_FLAGS.locationPin ? "Your pickup location" : "Pickup location" });
    }
  }, [libraries, point]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-300">
      <div ref={containerRef} className="h-72 w-full" role="region" aria-label="Google Map centered on India; click to choose a pickup location" />
      {loadError && (
        <p className="bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
          Google Maps couldn’t load. Check that the Maps JavaScript API is enabled and the key is valid.
        </p>
      )}
    </div>
  );
}
