"use client";

import { FormEvent, useState } from "react";
import { supabase } from "@/lib/supabase";
import ShopLocationPicker, { type ShopCoordinate } from "@/components/ShopLocationPicker";

export default function ShopMapPinSettings({
  shopId,
  initialLatitude,
  initialLongitude,
}: {
  shopId: string;
  initialLatitude: number | null;
  initialLongitude: number | null;
}) {
  const [location, setLocation] = useState<ShopCoordinate | null>(
    initialLatitude == null || initialLongitude == null
      ? null
      : { latitude: initialLatitude, longitude: initialLongitude },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    const { error: updateError } = await supabase
      .from("shops")
      .update({
        map_latitude: location?.latitude ?? null,
        map_longitude: location?.longitude ?? null,
      })
      .eq("id", shopId);
    if (updateError) {
      setError(updateError.message);
    } else {
      setNotice(
        location
          ? "Your stall map pin has been saved."
          : "Your approximate map location will be shown at the market center.",
      );
    }
    setBusy(false);
  }

  return (
    <section className="rounded-lg border border-[#e9e4d8] bg-white p-7 shadow-sm">
      <h2 className="text-xl font-semibold text-[#20251f]">Market map pin</h2>
      <form className="mt-5 space-y-4" onSubmit={(event) => void save(event)}>
        <ShopLocationPicker value={location} onChange={setLocation} />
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
