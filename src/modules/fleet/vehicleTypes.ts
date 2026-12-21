/**
 * Rihla vehicle catalogue. A driver registers exactly one vehicle from this list (plus its plate number);
 * agencies pick the vehicle a load needs, and matching is by exact type.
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

/** Vehicle / plate number: letters and digits only after removing spaces and dashes (e.g. MH12AB1234, DXBA12345). */
export function normalizeVehicleNumber(v: string): string {
  return v.toUpperCase().replace(/[\s-]/g, "");
}
export const VEHICLE_NUMBER_RE = /^[A-Z0-9]{4,15}$/;
