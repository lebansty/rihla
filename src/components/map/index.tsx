"use client";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/primitives";

// Leaflet touches `window`, so maps are client-only.
const loading = () => <Skeleton className="h-full min-h-60 w-full" />;

export const RouteMap = dynamic(() => import("./leaflet-maps").then((m) => m.RouteMap), { ssr: false, loading });
export const LiveMap = dynamic(() => import("./leaflet-maps").then((m) => m.LiveMap), { ssr: false, loading });
export const FleetMap = dynamic(() => import("./leaflet-maps").then((m) => m.FleetMap), { ssr: false, loading });
export const LoadsMap = dynamic(() => import("./leaflet-maps").then((m) => m.LoadsMap), { ssr: false, loading });
export const PickerMap = dynamic(() => import("./leaflet-maps").then((m) => m.PickerMap), { ssr: false, loading });

export type { FleetTruck, LoadPin } from "./leaflet-maps";
