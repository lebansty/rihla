"use client";
import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { LatLng } from "@/lib/geo/geo";

const OSM_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const INDIA_CENTER: LatLng = [21.5, 76.5];

function Tiles() {
  return <TileLayer url={OSM_URL} attribution={OSM_ATTRIBUTION} maxZoom={19} />;
}

function FitBounds({ points, padding = 40, once = true }: { points: LatLng[]; padding?: number; once?: boolean }) {
  const map = useMap();
  const done = useRef(false);
  const key = points.length ? `${points[0]}|${points[points.length - 1]}|${points.length}` : "";
  useEffect(() => {
    if (!points.length || (once && done.current)) return;
    if (points.length === 1) map.setView(points[0], 11);
    else map.fitBounds(L.latLngBounds(points), { padding: [padding, padding] });
    done.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

const pinIcon = (color: string, label: string) =>
  L.divIcon({
    className: "truck-marker",
    iconSize: [28, 36],
    iconAnchor: [14, 34],
    html: `<svg width="28" height="36" viewBox="0 0 28 36"><path d="M14 0C6.3 0 0 6.1 0 13.7 0 24 14 36 14 36s14-12 14-22.3C28 6.1 21.7 0 14 0z" fill="${color}"/><circle cx="14" cy="13.5" r="8" fill="#fff"/><text x="14" y="17.5" text-anchor="middle" font-size="11" font-weight="700" font-family="Inter,Arial" fill="${color}">${label}</text></svg>`,
  });

const truckIcon = (color = "#0FA3A3", heading: number | null = null, pulse = true) =>
  L.divIcon({
    className: "truck-marker",
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `<div style="position:relative;width:44px;height:44px">
      ${pulse ? `<span class="pulse-ring" style="position:absolute;inset:6px;border-radius:999px;background:${color};opacity:.5"></span>` : ""}
      <div style="position:absolute;inset:6px;border-radius:999px;background:#0B1F3A;border:3px solid ${color};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.3)">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>
      </div>
      ${heading !== null ? `<div style="position:absolute;left:50%;top:50%;width:0;height:0;transform:translate(-50%,-50%) rotate(${heading}deg)"><div style="position:absolute;left:-5px;top:-27px;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid ${color}"></div></div>` : ""}
    </div>`,
  });

export const PICKUP_COLOR = "#0B1F3A";
export const DROP_COLOR = "#0FA3A3";

export interface RouteMapProps {
  route?: LatLng[];
  pickup?: LatLng | null;
  drop?: LatLng | null;
  height?: number | string;
  className?: string;
}

export function RouteMap({ route = [], pickup, drop, height = 320, className }: RouteMapProps) {
  const pts = useMemo(() => (route.length ? route : ([pickup, drop].filter(Boolean) as LatLng[])), [route, pickup, drop]);
  return (
    <MapContainer center={pts[0] ?? INDIA_CENTER} zoom={pts.length ? 8 : 5} style={{ height, width: "100%" }} className={className} scrollWheelZoom={false}>
      <Tiles />
      {route.length > 1 && <Polyline positions={route} pathOptions={{ color: "#1B3F70", weight: 5, opacity: 0.75 }} />}
      {pickup && <Marker position={pickup} icon={pinIcon(PICKUP_COLOR, "A")} />}
      {drop && <Marker position={drop} icon={pinIcon(DROP_COLOR, "B")} />}
      <FitBounds points={pts} once={false} />
    </MapContainer>
  );
}

export interface LiveMapProps extends RouteMapProps {
  trail: LatLng[];
  truck: { lat: number; lng: number; heading: number | null } | null;
  follow?: boolean;
}

function Follow({ truck }: { truck: LiveMapProps["truck"] }) {
  const map = useMap();
  useEffect(() => {
    if (truck) map.panTo([truck.lat, truck.lng], { animate: true, duration: 0.8 });
  }, [truck, map]);
  return null;
}

export function LiveMap({ route = [], pickup, drop, trail, truck, height = 420, follow, className }: LiveMapProps) {
  const pts = useMemo(() => (route.length ? route : ([pickup, drop].filter(Boolean) as LatLng[])), [route, pickup, drop]);
  return (
    <MapContainer center={pts[0] ?? INDIA_CENTER} zoom={8} style={{ height, width: "100%" }} className={className}>
      <Tiles />
      {route.length > 1 && <Polyline positions={route} pathOptions={{ color: "#94a3b8", weight: 6, opacity: 0.7, dashArray: "2 10", lineCap: "round" }} />}
      {trail.length > 1 && <Polyline positions={trail} pathOptions={{ color: "#0FA3A3", weight: 6, opacity: 0.95 }} />}
      {pickup && <Marker position={pickup} icon={pinIcon(PICKUP_COLOR, "A")} />}
      {drop && <Marker position={drop} icon={pinIcon(DROP_COLOR, "B")} />}
      {truck && <Marker position={[truck.lat, truck.lng]} icon={truckIcon("#0FA3A3", truck.heading)} zIndexOffset={1000} />}
      <FitBounds points={pts} />
      {follow && <Follow truck={truck} />}
    </MapContainer>
  );
}

export interface FleetTruck {
  tripId: string;
  status: string;
  color: string;
  label: string;
  sub: string;
  lat: number;
  lng: number;
  href: string;
}

export function FleetMap({ trucks, height = 560 }: { trucks: FleetTruck[]; height?: number | string }) {
  const pts = trucks.map((t) => [t.lat, t.lng] as LatLng);
  return (
    <MapContainer center={INDIA_CENTER} zoom={5} style={{ height, width: "100%" }}>
      <Tiles />
      {trucks.map((t) => (
        <Marker key={t.tripId} position={[t.lat, t.lng]} icon={truckIcon(t.color, null, t.status === "IN_TRANSIT")}>
          <Popup>
            <div className="text-sm">
              <p className="font-semibold">{t.label}</p>
              <p className="text-slate-600">{t.sub}</p>
              <a href={t.href} className="font-semibold text-teal-700">
                Open trip →
              </a>
            </div>
          </Popup>
        </Marker>
      ))}
      <FitBounds points={pts.length ? pts : [INDIA_CENTER]} padding={60} />
    </MapContainer>
  );
}

export interface LoadPin {
  id: string;
  pickup: LatLng;
  drop: LatLng;
  label: string;
}

export function LoadsMap({ loads, height = 360, selected }: { loads: LoadPin[]; height?: number | string; selected?: string | null }) {
  const pts = loads.flatMap((l) => [l.pickup, l.drop]);
  return (
    <MapContainer center={INDIA_CENTER} zoom={5} style={{ height, width: "100%" }}>
      <Tiles />
      {loads.map((l) => (
        <Polyline key={l.id} positions={[l.pickup, l.drop]} pathOptions={{ color: selected === l.id ? "#0FA3A3" : "#1B3F70", weight: selected === l.id ? 5 : 3, dashArray: "6 6" }}>
          <Tooltip sticky>{l.label}</Tooltip>
        </Polyline>
      ))}
      {loads.map((l) => (
        <CircleMarker key={`${l.id}-p`} center={l.pickup} radius={6} pathOptions={{ color: "#0B1F3A", fillColor: "#0B1F3A", fillOpacity: 1 }} />
      ))}
      {loads.map((l) => (
        <CircleMarker key={`${l.id}-d`} center={l.drop} radius={6} pathOptions={{ color: "#0FA3A3", fillColor: "#0FA3A3", fillOpacity: 1 }} />
      ))}
      <FitBounds points={selected ? loads.filter((l) => l.id === selected).flatMap((l) => [l.pickup, l.drop]) : pts.length ? pts : [INDIA_CENTER]} once={false} />
    </MapContainer>
  );
}

function ClickHandler({ onClick }: { onClick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onClick([e.latlng.lat, e.latlng.lng]) });
  return null;
}

/** Click the map to set pickup (A) / drop (B). */
export function PickerMap({ pickup, drop, route = [], onPick, height = 360 }: { pickup: LatLng | null; drop: LatLng | null; route?: LatLng[]; onPick: (p: LatLng) => void; height?: number | string }) {
  const pts = route.length ? route : ([pickup, drop].filter(Boolean) as LatLng[]);
  return (
    <MapContainer center={pickup ?? INDIA_CENTER} zoom={pickup ? 9 : 5} style={{ height, width: "100%", cursor: "crosshair" }}>
      <Tiles />
      <ClickHandler onClick={onPick} />
      {route.length > 1 && <Polyline positions={route} pathOptions={{ color: "#1B3F70", weight: 5, opacity: 0.8 }} />}
      {pickup && <Marker position={pickup} icon={pinIcon(PICKUP_COLOR, "A")} />}
      {drop && <Marker position={drop} icon={pinIcon(DROP_COLOR, "B")} />}
      <FitBounds points={pts} once={false} />
    </MapContainer>
  );
}
