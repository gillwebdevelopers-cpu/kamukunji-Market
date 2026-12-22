"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { supabase } from "@/lib/supabase";

const center: [number, number] = [-1.2858, 36.8355];
const streets = ["Landhies Rd", "Sakwa Rd", "Digo Rd", "Mfangano St"];
const categories = [
  "Utensils & Kitchenware",
  "Household Plastics",
  "Carpets & Beddings",
  "Footwear & Bags",
  "Electronics",
  "Hardware & Jua Kali",
  "Cosmetics & Hair",
  "Baby Items & Toys",
];

type Shop = {
  id: string;
  name: string;
  slug: string;
  street: string;
  building_name: string;
  floor_number: string;
  stall_number: string;
  is_physically_open: boolean;
  map_latitude: number | null;
  map_longitude: number | null;
  categories: string[];
  storefront_image_url: string | null;
};

function MapCanvas({
  shops,
  selectedShopId,
  onSelect,
  userLocation,
  directionsTo,
}: {
  shops: Shop[];
  selectedShopId: string | null;
  onSelect: (id: string) => void;
  userLocation: [number, number] | null;
  directionsTo: [number, number] | null;
}) {
  const mapElement = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    let map: import("leaflet").Map | undefined;

    async function renderMap() {
      const L = await import("leaflet");
      if (!active || !mapElement.current) return;

      map = L.map(mapElement.current, { scrollWheelZoom: true }).setView(userLocation ?? center, userLocation ? 15 : 16);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 20,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);

      const icon = L.divIcon({
        className: "kamukunji-map-pin",
        html: '<span aria-hidden="true"></span>',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      const markers: import("leaflet").Marker[] = [];
      shops.forEach((shop) => {
        const hasCoordinates =
          typeof shop.map_latitude === "number" && typeof shop.map_longitude === "number";
        const coordinates: [number, number] = hasCoordinates
          ? [shop.map_latitude ?? center[0], shop.map_longitude ?? center[1]]
          : center;
        const marker = L.marker(
          coordinates,
          { icon, title: shop.name },
        ).addTo(map!);
        markers.push(marker);

        const popup = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = shop.name;
        const location = document.createElement("p");
        location.textContent = `${shop.building_name} · Floor ${shop.floor_number} · Stall ${shop.stall_number}`;
        const status = document.createElement("p");
        status.textContent = shop.is_physically_open ? "Open now" : "Closed";
        const precision = document.createElement("p");
        precision.textContent = hasCoordinates
          ? `${shop.street} · Stall pin`
          : `Approximate market center · ${shop.street}`;
        const link = document.createElement("a");
        link.href = `/shop/${encodeURIComponent(shop.slug)}`;
        link.textContent = "Visit storefront";
        popup.append(title, location, status, precision, link);
        if (shop.storefront_image_url) {
          const image = document.createElement("img");
          image.src = shop.storefront_image_url;
          image.alt = `${shop.name} storefront`;
          image.width = 180;
          image.height = 100;
          image.style.cssText = "display:block;width:180px;height:100px;object-fit:cover;margin:8px 0";
          popup.prepend(image);
        }
        marker.bindPopup(popup);
        marker.bindTooltip(`${shop.building_name} · ${shop.name}`, {
          permanent: false,
          direction: "top",
          offset: [0, -10],
        });
        marker.on("click", () => onSelect(shop.id));
        if (shop.id === selectedShopId) marker.openPopup();
      });
      if (userLocation) {
        L.circleMarker(userLocation, {
          radius: 8,
          color: "#fff",
          weight: 3,
          fillColor: "#2563eb",
          fillOpacity: 1,
        }).addTo(map).bindPopup("Your current location");
      }
      if (userLocation && directionsTo) {
        const route = L.polyline([userLocation, directionsTo], {
          color: "#dc2626",
          weight: 5,
          opacity: 0.85,
          dashArray: "8 8",
        }).addTo(map);
        map.fitBounds(route.getBounds(), { padding: [32, 32], maxZoom: 19 });
      } else if (selectedShopId) {
        const target = shops.find((shop) => shop.id === selectedShopId);
        if (target) {
          map.setView(
            target.map_latitude !== null && target.map_longitude !== null
              ? [target.map_latitude, target.map_longitude]
              : center,
            18,
          );
        }
      }
      const updateBuildingLabels = () => {
        markers.forEach((marker, index) => {
          const shop = shops[index];
          if (map!.getZoom() >= 17) marker.openTooltip();
          else marker.closeTooltip();
          if (!shop) return;
        });
      };
      map.on("zoomend", updateBuildingLabels);
      updateBuildingLabels();
    }

    void renderMap();
    return () => {
      active = false;
      map?.remove();
    };
  }, [directionsTo, onSelect, selectedShopId, shops, userLocation]);

  return (
    <div
      ref={mapElement}
      role="application"
      aria-label="Interactive map of Kamukunji Market shops"
      className="h-[min(65vh,620px)] min-h-[360px] w-full rounded-lg bg-[#e6ecdf]"
    />
  );
}

export default function MarketMap({
  initialShopId = null,
  initialDirections = false,
  initialSearchQuery = "",
}: {
  initialShopId?: string | null;
  initialDirections?: boolean;
  initialSearchQuery?: string;
}) {
  const [shops, setShops] = useState<Shop[]>([]);
  const [street, setStreet] = useState("");
  const [building, setBuilding] = useState("");
  const [floor, setFloor] = useState("");
  const [category, setCategory] = useState("");
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(initialShopId);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [directionsRequested] = useState(initialDirections);
  const [locationError, setLocationError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadMapData() {
      const [{ data: shopData, error: shopError }, { data: productData, error: productError }] =
        await Promise.all([
          supabase
            .from("shops")
            .select(
              "id,name,slug,street,building_name,floor_number,stall_number,is_physically_open,map_latitude,map_longitude,storefront_image_url",
            )
            .order("name"),
          supabase.from("products").select("shop_id,category").eq("verification_status", "approved"),
        ]);
      if (shopError) throw shopError;
      if (productError) throw productError;
      if (!active) return;

      const categoriesByShop = new Map<string, Set<string>>();
      for (const product of productData ?? []) {
        const current = categoriesByShop.get(product.shop_id) ?? new Set<string>();
        current.add(product.category);
        categoriesByShop.set(product.shop_id, current);
      }
      setShops(
        (shopData ?? []).map((shop) => ({
          ...shop,
          categories: [...(categoriesByShop.get(shop.id) ?? [])],
        })) as Shop[],
      );
      setLoading(false);
    }

    void loadMapData().catch((loadError: unknown) => {
      if (active) {
        setError(loadError instanceof Error ? loadError.message : "Could not load market locations.");
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!directionsRequested) return;
    if (!navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        setLocationError("");
        setUserLocation([position.coords.latitude, position.coords.longitude]);
      },
      (geoError) => setLocationError(geoError.message),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [directionsRequested]);

  const buildingOptions = useMemo(
    () => [...new Set(shops.map((shop) => shop.building_name))].sort(),
    [shops],
  );
  const floorOptions = useMemo(
    () => [...new Set(shops.map((shop) => shop.floor_number))].sort(),
    [shops],
  );
  const filteredShops = useMemo(
    () => shops.filter((shop) =>
      (!street || shop.street === street)
      && (!building || shop.building_name === building)
      && (!floor || shop.floor_number === floor)
      && (!category || shop.categories.includes(category))
      && (!searchQuery.trim() || [
        shop.name, shop.street, shop.building_name, shop.floor_number, shop.stall_number,
        ...shop.categories,
      ].some((value) => value.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()))),
    ),
    [building, category, floor, searchQuery, shops, street],
  );
  const selectShop = useCallback((id: string) => setSelectedShopId(id), []);
  const hasApproximateLocations = filteredShops.some((shop) => shop.map_latitude === null);
  const selectedShop = shops.find((shop) => shop.id === selectedShopId) ?? null;
  const directionsTo = useMemo<[number, number] | null>(
    () => directionsRequested && selectedShop
      ? [
        selectedShop.map_latitude ?? center[0],
        selectedShop.map_longitude ?? center[1],
      ]
      : null,
    [directionsRequested, selectedShop],
  );
  const routeDistanceKm = userLocation && directionsTo
    ? (() => {
      const radians = (degrees: number) => degrees * Math.PI / 180;
      const [lat1, lon1] = userLocation;
      const [lat2, lon2] = directionsTo;
      const dLat = radians(lat2 - lat1);
      const dLon = radians(lon2 - lon1);
      const a = Math.sin(dLat / 2) ** 2
        + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
      return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    })()
    : null;
  const routeBearing = userLocation && directionsTo
    ? (() => {
      const radians = (degrees: number) => degrees * Math.PI / 180;
      const [lat1, lon1] = userLocation.map(radians);
      const [lat2, lon2] = directionsTo.map(radians);
      const y = Math.sin(lon2 - lon1) * Math.cos(lat2);
      const x = Math.cos(lat1) * Math.sin(lat2)
        - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lon2 - lon1);
      const bearing = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
      return ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"][
        Math.round(bearing / 45) % 8
      ];
    })()
    : null;

  return (
    <main className="min-h-screen bg-[#f7f5ef] px-4 py-8 sm:px-7 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <header className="mb-7">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#c36c37]">
            Kamukunji, Nairobi
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#20251f] sm:text-5xl">
            Find the stall. Meet the trader.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#68716a]">
            Explore market locations and filter shops by street, building, floor, and products.
          </p>
        </header>

        <section
          aria-label="Map filters"
          className="mb-5 grid gap-3 rounded-lg border border-[#e9e4d8] bg-white p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <label className="sr-only" htmlFor="map-location-search">Search locations</label>
          <input id="map-location-search" type="search" value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search locations"
            className="rounded-lg border border-[#deded6] px-3 py-3 text-sm" />
          <select
            aria-label="Filter map by street"
            value={street}
            onChange={(event) => setStreet(event.target.value)}
            className="rounded-lg border border-[#deded6] px-3 py-3 text-sm"
          >
            <option value="">All streets</option>
            {streets.map((value) => <option key={value}>{value}</option>)}
          </select>
          <select
            aria-label="Filter map by building"
            value={building}
            onChange={(event) => setBuilding(event.target.value)}
            className="rounded-lg border border-[#deded6] px-3 py-3 text-sm"
          >
            <option value="">All buildings</option>
            {buildingOptions.map((value) => <option key={value}>{value}</option>)}
          </select>
          <select
            aria-label="Filter map by floor"
            value={floor}
            onChange={(event) => setFloor(event.target.value)}
            className="rounded-lg border border-[#deded6] px-3 py-3 text-sm"
          >
            <option value="">All floors</option>
            {floorOptions.map((value) => <option key={value}>{value}</option>)}
          </select>
          <select
            aria-label="Filter map by product category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="rounded-lg border border-[#deded6] px-3 py-3 text-sm"
          >
            <option value="">All categories</option>
            {categories.map((value) => <option key={value}>{value}</option>)}
          </select>
        </section>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => {
            setLocationError("");
            if (!navigator.geolocation) {
              setLocationError("Location access is not available in this browser.");
              return;
            }
            navigator.geolocation.getCurrentPosition(
              (position) => setUserLocation([position.coords.latitude, position.coords.longitude]),
              (geoError) => setLocationError(geoError.message),
              { enableHighAccuracy: true, timeout: 10000 },
            );
          }} className="border border-[#0B192C] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B192C]">Get my location</button>
          {locationError && <p role="status" className="text-sm text-red-700">{locationError}</p>}
        </div>

        {directionsRequested && selectedShop && (
          <section className="mb-4 rounded-lg border border-[#e9e4d8] bg-white p-4" aria-live="polite">
            <h2 className="font-semibold text-[#20251f]">
              Directions to {selectedShop.building_name} · Stall {selectedShop.stall_number}
            </h2>
            {routeDistanceKm === null ? (
              <p className="mt-1 text-sm text-[#68716a]">
                Waiting for your current GPS position. If location is unavailable, use “Get my location” and allow browser access.
              </p>
            ) : (
              <>
                <p className="mt-1 text-sm font-semibold text-[#0B192C]">
                  Direct distance: {routeDistanceKm < 1
                    ? `${Math.round(routeDistanceKm * 1000)} m`
                    : `${routeDistanceKm.toFixed(2)} km`}
                </p>
                <p className="mt-1 text-sm text-[#68716a]">
                  Step 1 of 1: Head {routeBearing} toward the pinned stall. The line shows direct distance; follow market aisles.
                </p>
              </>
            )}
            {selectedShop.map_latitude === null && (
              <p className="mt-1 text-xs text-amber-800">This stall has no exact pin yet; directions point to the market center.</p>
            )}
          </section>
        )}

        {error && (
          <p role="alert" className="mb-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {hasApproximateLocations && (
          <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Some stalls are shown at the market center until the seller adds their precise map pin in the dashboard.
          </p>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(18rem,0.7fr)]">
          <section className="relative z-10 isolate overflow-hidden rounded-lg border border-[#e9e4d8] bg-white p-2 shadow-sm">
            {loading ? (
              <div className="flex h-[min(65vh,620px)] min-h-[360px] items-center justify-center text-sm text-[#68716a]">
                Loading OpenStreetMap…
              </div>
            ) : (
              <MapCanvas
                shops={filteredShops}
                selectedShopId={selectedShopId}
                onSelect={selectShop}
                userLocation={userLocation}
                directionsTo={directionsTo}
              />
            )}
          </section>
          <section className="max-h-[min(65vh,620px)] overflow-y-auto rounded-lg border border-[#e9e4d8] bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold text-[#20251f]">Stalls on this map</h2>
              <span className="text-xs text-[#68716a]">{filteredShops.length}</span>
            </div>
            {filteredShops.length === 0 ? (
              <p className="rounded-lg bg-[#f7f5ef] p-4 text-sm text-[#68716a]">
                No shops match these map filters.
              </p>
            ) : (
              <ul className="space-y-2">
                {filteredShops.map((shop) => (
                  <li key={shop.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedShopId(shop.id)}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        selectedShopId === shop.id
                          ? "border-[#176b45] bg-[#f1f8f3]"
                          : "border-[#ece9e1] hover:bg-[#fbfaf6]"
                      }`}
                    >
                      <span className="flex items-start gap-2">
                        <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#176b45]" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-[#20251f]">
                            {shop.name}
                          </span>
                          <span className="mt-1 block text-xs text-[#68716a]">
                            {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}
                          </span>
                          <span
                            className={`mt-1 block text-xs font-medium ${
                              shop.is_physically_open ? "text-green-800" : "text-[#68716a]"
                            }`}
                          >
                            {shop.is_physically_open ? "Open now" : "Closed"}
                            {shop.map_latitude === null && " · Approximate pin"}
                          </span>
                        </span>
                      </span>
                    </button>
                    <Link
                      href={`/shop/${shop.slug}`}
                      className="ml-9 mt-1 inline-block text-xs font-semibold text-[#176b45] hover:underline"
                    >
                      Visit storefront
                    </Link>
                    <Link
                      href={`/map?shopId=${encodeURIComponent(shop.id)}&directions=1`}
                      className="ml-3 mt-1 inline-block text-xs font-semibold text-[#176b45] hover:underline"
                    >
                      Get directions
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
