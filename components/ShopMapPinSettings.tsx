"use client";

import { FormEvent, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function ShopMapPinSettings({
  shopId,
  initialLatitude,
  initialLongitude,
}: {
  shopId: string;
  initialLatitude: number | null;
  initialLongitude: number | null;
}) {
  const [latitude, setLatitude] = useState(
    initialLatitude == null ? "" : String(initialLatitude),
  );
  const [longitude, setLongitude] = useState(
    initialLongitude == null ? "" : String(initialLongitude),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function captureCurrentLocation() {
    setError("");
    if (!navigator.geolocation) {
      setError("Location access is not available in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(String(position.coords.latitude));
        setLongitude(String(position.coords.longitude));
      },
      (geoError) => setError(geoError.message),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    const lat = latitude.trim() ? Number(latitude) : null;
    const lng = longitude.trim() ? Number(longitude) : null;
    if ((lat === null) !== (lng === null)) {
      setError("Enter both map coordinates, or clear both fields.");
      setBusy(false);
      return;
    }
    if (
      lat !== null
      && lng !== null
      && (
        !Number.isFinite(lat)
        || !Number.isFinite(lng)
        || Math.abs(lat - -1.2858) > 0.03
        || Math.abs(lng - 36.8355) > 0.03
      )
    ) {
      setError("Choose coordinates within the Kamukunji Market area.");
      setBusy(false);
      return;
    }

    const { error: updateError } = await supabase
      .from("shops")
      .update({ map_latitude: lat, map_longitude: lng })
      .eq("id", shopId);
    if (updateError) {
      setError(updateError.message);
    } else {
      setNotice(
        lat === null
          ? "Your approximate map location will be shown at the market center."
          : "Your stall map pin has been saved.",
      );
    }
    setBusy(false);
  }

  return (
    <section className="rounded-lg border border-[#e9e4d8] bg-white p-7 shadow-sm">
      <h2 className="text-xl font-semibold text-[#20251f]">Market map pin</h2>
      <p className="mt-1 text-sm leading-6 text-[#68716a]">
        Add your stall coordinates so buyers can find its precise position.
        Leave both empty to use the market-center fallback.
      </p>
      <form className="mt-5 space-y-4" onSubmit={(event) => void save(event)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-[#343c36]">
            Latitude
            <input
              type="number"
              step="any"
              value={latitude}
              onChange={(event) => setLatitude(event.target.value)}
              placeholder="-1.2858"
              className="mt-2 w-full rounded-lg border border-[#deded6] px-3 py-3"
            />
          </label>
          <label className="text-sm font-medium text-[#343c36]">
            Longitude
            <input
              type="number"
              step="any"
              value={longitude}
              onChange={(event) => setLongitude(event.target.value)}
              placeholder="36.8355"
              className="mt-2 w-full rounded-lg border border-[#deded6] px-3 py-3"
            />
          </label>
        </div>
        <a
          href="https://www.openstreetmap.org/?mlat=-1.2858&mlon=36.8355#map=17/-1.2858/36.8355"
          target="_blank"
          rel="noreferrer"
          className="inline-block text-sm font-semibold text-[#176b45] hover:underline"
        >
          Find coordinates in OpenStreetMap
        </a>
        <button type="button" onClick={captureCurrentLocation} className="ml-4 text-sm font-semibold text-[#0B192C] underline">
          Capture current GPS pin
        </button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
        <button
          type="submit"
          disabled={busy}
          className="block w-full rounded-lg border border-[#176b45] px-4 py-3 font-semibold text-[#176b45] hover:bg-[#f1f8f3] disabled:opacity-60"
        >
          {busy ? "Saving map pin…" : "Save map pin"}
        </button>
      </form>
    </section>
  );
}
