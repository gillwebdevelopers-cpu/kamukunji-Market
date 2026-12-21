"use client";

import { useEffect, useRef, useState } from "react";

const marketCenter: [number, number] = [-1.2858, 36.8355];

export type ShopCoordinate = {
  latitude: number;
  longitude: number;
};

function isWithinMarket(latitude: number, longitude: number) {
  return (
    Number.isFinite(latitude)
    && Number.isFinite(longitude)
    && Math.abs(latitude - marketCenter[0]) <= 0.03
    && Math.abs(longitude - marketCenter[1]) <= 0.03
  );
}

export default function ShopLocationPicker({
  value,
  onChange,
}: {
  value: ShopCoordinate | null;
  onChange: (coordinate: ShopCoordinate | null) => void;
}) {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const markerRef = useRef<import("leaflet").CircleMarker | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const [error, setError] = useState("");

  useEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
  }, [onChange, value]);

  useEffect(() => {
    let active = true;
    let map: import("leaflet").Map | undefined;

    async function initializeMap() {
      const L = await import("leaflet");
      if (!active || !mapElement.current) return;

      map = L.map(mapElement.current).setView(marketCenter, 16);
      leafletRef.current = L;
      mapRef.current = map;
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 20,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      map.on("click", (event: import("leaflet").LeafletMouseEvent) => {
        const { lat, lng } = event.latlng;
        if (!isWithinMarket(lat, lng)) {
          setError("Choose a pin within the Kamukunji Market area.");
          return;
        }
        setError("");
        onChangeRef.current({ latitude: lat, longitude: lng });
      });
      if (valueRef.current) {
        markerRef.current = L.circleMarker(
          [valueRef.current.latitude, valueRef.current.longitude],
          { radius: 9, color: "#fff", weight: 3, fillColor: "#0b192c", fillOpacity: 1 },
        ).addTo(map);
        map.setView([valueRef.current.latitude, valueRef.current.longitude], 18);
      }
    }

    void initializeMap();
    return () => {
      active = false;
      mapRef.current = null;
      markerRef.current = null;
      leafletRef.current = null;
      map?.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L) return;

    markerRef.current?.remove();
    markerRef.current = null;
    if (value) {
      markerRef.current = L.circleMarker([value.latitude, value.longitude], {
        radius: 9,
        color: "#fff",
        weight: 3,
        fillColor: "#0b192c",
        fillOpacity: 1,
      }).addTo(map);
      map.setView([value.latitude, value.longitude], Math.max(map.getZoom(), 18));
    }
  }, [value]);

  function useCurrentLocation() {
    setError("");
    if (!navigator.geolocation) {
      setError("Location access is not available in this browser.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!isWithinMarket(coords.latitude, coords.longitude)) {
          setError("Your current location is outside the Kamukunji Market area.");
          return;
        }
        onChangeRef.current({ latitude: coords.latitude, longitude: coords.longitude });
      },
      (geoError) => setError(geoError.message),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <div>
      <p className="mb-2 text-sm text-[#68716a]">
        Tap your stall on the map or use your current GPS location.
      </p>
      <div
        ref={mapElement}
        role="application"
        aria-label="Click-to-pin map of Kamukunji Market"
        className="h-[320px] w-full rounded-lg bg-[#e6ecdf]"
      />
      <button
        type="button"
        onClick={useCurrentLocation}
        className="mt-3 rounded-lg border border-[#0B192C] px-4 py-2.5 text-sm font-semibold text-[#0B192C]"
      >
        Use My Current GPS Location
      </button>
      <p className="mt-2 text-xs text-[#68716a]">
        {value
          ? `Selected pin: ${value.latitude.toFixed(6)}, ${value.longitude.toFixed(6)}`
          : "No exact pin selected; the map will use the market center."}
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
