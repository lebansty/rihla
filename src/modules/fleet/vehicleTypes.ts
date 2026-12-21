/**
 * Rihla vehicle catalogue. A driver registers exactly one vehicle from this list (plus its plate number);
 * agencies pick the vehicle a load needs. A driver sees and can take loads their vehicle can carry: same kind of
 * vehicle at the same or a smaller size, and weight within capacity (see `vehicleFit`).
 * Values must match the Prisma `VehicleType` enum (unit-tested).
 */
export interface VehicleTypeInfo {
  value: string;
  label: string;
  group: string;
  /** Rated capacity in tonnes (payload; lifting capacity for forklifts and cranes). */
  capacityTonnes: number;
}

const BODY = {
  OPEN: "Open body",
  COVERED: "Covered body",
  CHILLER: "Chiller (cooler)",
  REEFER: "Reefer (refrigerated)",
  BOOM: "Boom truck",
  BREAKDOWN: "Breakdown truck",
} as const;

function tonClass(tons: number, bodies: (keyof typeof BODY)[]): VehicleTypeInfo[] {
  return bodies.map((b) => ({ value: `T${tons}_${b}`, label: `${tons} ton · ${BODY[b]}`, group: `${tons} Ton`, capacityTonnes: tons }));
}

export const VEHICLE_TYPES = [
  ...tonClass(1, ["OPEN", "COVERED"]),
  ...tonClass(3, ["OPEN", "COVERED", "CHILLER", "REEFER", "BOOM", "BREAKDOWN"]),
  ...tonClass(5, ["OPEN", "COVERED", "CHILLER", "REEFER", "BOOM", "BREAKDOWN"]),
  ...tonClass(7, ["OPEN", "COVERED", "CHILLER", "REEFER", "BOOM", "BREAKDOWN"]),
  ...tonClass(10, ["OPEN", "COVERED", "CHILLER", "REEFER"]),
  { value: "FT20_CONTAINER", label: "20 ft · Container truck", group: "20 Feet", capacityTonnes: 20 },
  { value: "FT20_COVERED", label: "20 ft · Covered body", group: "20 Feet", capacityTonnes: 20 },
  { value: "FT20_CHILLER", label: "20 ft · Chiller (cooler)", group: "20 Feet", capacityTonnes: 20 },
  { value: "FT20_REEFER", label: "20 ft · Reefer (refrigerated)", group: "20 Feet", capacityTonnes: 20 },
  { value: "FT40_CONTAINER_TRAILER", label: "40 ft · Container trailer", group: "40 Feet", capacityTonnes: 30 },
  { value: "FT40_FLATBED", label: "40 ft · Flat bed container", group: "40 Feet", capacityTonnes: 30 },
  { value: "FT40_SIDE_CURTAIN", label: "40 ft · Side curtain container", group: "40 Feet", capacityTonnes: 30 },
  { value: "FT40_TRAILER_CRANE", label: "40 ft · Container trailer with crane", group: "40 Feet", capacityTonnes: 30 },
  { value: "FORKLIFT_3T", label: "Forklift · 3 ton", group: "Forklift", capacityTonnes: 3 },
  { value: "FORKLIFT_5T", label: "Forklift · 5 ton", group: "Forklift", capacityTonnes: 5 },
  { value: "FORKLIFT_7T", label: "Forklift · 7 ton", group: "Forklift", capacityTonnes: 7 },
  { value: "CRANE_100T", label: "Crane · 100 ton", group: "Crane", capacityTonnes: 100 },
  { value: "CRANE_200T", label: "Crane · 200 ton", group: "Crane", capacityTonnes: 200 },
] as const satisfies readonly VehicleTypeInfo[];

export type VehicleTypeValue = (typeof VEHICLE_TYPES)[number]["value"];
export const VEHICLE_TYPE_VALUES = VEHICLE_TYPES.map((t) => t.value) as [VehicleTypeValue, ...VehicleTypeValue[]];

/** Groups in display order, for <optgroup>s. */
export const VEHICLE_GROUPS: { group: string; types: VehicleTypeInfo[] }[] = VEHICLE_TYPES.reduce<{ group: string; types: VehicleTypeInfo[] }[]>((acc, t) => {
  const g = acc.find((x) => x.group === t.group);
  if (g) g.types.push(t);
  else acc.push({ group: t.group, types: [t] });
  return acc;
}, []);

export function vehicleLabel(v: string | null | undefined): string {
  return VEHICLE_TYPES.find((t) => t.value === v)?.label ?? "—";
}

export function capacityFor(v: string): number | null {
  return VEHICLE_TYPES.find((t) => t.value === v)?.capacityTonnes ?? null;
}

/**
 * What kind of work a vehicle does. A driver can carry a load that needs the same kind of vehicle at the same or a
 * smaller size: a 5 ton open body can take a 3 ton open-body load, a 40 ft container trailer can take a 20 ft
 * container, a 7 ton forklift can do a 3 ton forklift job. Body kinds never mix (an open body can't do a reefer load).
 */
function kindOf(v: string): string {
  const ton = /^T\d+_(\w+)$/.exec(v);
  if (ton) return ton[1]; // OPEN, COVERED, CHILLER, REEFER, BOOM, BREAKDOWN
  if (v === "FT20_COVERED" || v === "FT20_CHILLER" || v === "FT20_REEFER") return v.slice(5);
  if (v === "FT20_CONTAINER" || v === "FT40_CONTAINER_TRAILER" || v === "FT40_TRAILER_CRANE") return "CONTAINER";
  if (v.startsWith("FORKLIFT_")) return "FORKLIFT";
  if (v.startsWith("CRANE_")) return "CRANE";
  return v; // FT40_FLATBED, FT40_SIDE_CURTAIN: only their own type
}

/** Load types (the vehicle a load asks for) that a driver with this vehicle can carry. */
export function loadTypesFor(driverVehicle: string): VehicleTypeValue[] {
  const mine = VEHICLE_TYPES.find((t) => t.value === driverVehicle);
  if (!mine) return [];
  return VEHICLE_TYPES.filter((t) => {
    // A load that needs the on-board crane can only go on a trailer with a crane.
    if (t.value === "FT40_TRAILER_CRANE" && driverVehicle !== "FT40_TRAILER_CRANE") return false;
    return kindOf(t.value) === kindOf(mine.value) && t.capacityTonnes <= mine.capacityTonnes;
  }).map((t) => t.value);
}

/**
 * Can this driver's vehicle carry the load? Same kind of vehicle at the same or a smaller size, and the load's
 * weight must not exceed the vehicle's capacity. Returns the reason when it can't.
 */
export function vehicleFit(driverVehicle: string | null | undefined, load: { vehicleType: string; weightTonnes: number }): { ok: true } | { ok: false; reason: string } {
  if (!driverVehicle) return { ok: false, reason: "Your vehicle type is not set — contact Rihla." };
  const cap = capacityFor(driverVehicle);
  if (!loadTypesFor(driverVehicle).includes(load.vehicleType as VehicleTypeValue))
    return { ok: false, reason: `This load needs a ${vehicleLabel(load.vehicleType)}. Your vehicle (${vehicleLabel(driverVehicle)}) can't carry it.` };
  if (cap !== null && load.weightTonnes > cap) return { ok: false, reason: `This load weighs ${load.weightTonnes} t. Your vehicle carries up to ${cap} t.` };
  return { ok: true };
}

/** Vehicle / plate number: letters and digits only after removing spaces and dashes (e.g. MH12AB1234, DXBA12345). */
export function normalizeVehicleNumber(v: string): string {
  return v.toUpperCase().replace(/[\s-]/g, "");
}
export const VEHICLE_NUMBER_RE = /^[A-Z0-9]{4,15}$/;
