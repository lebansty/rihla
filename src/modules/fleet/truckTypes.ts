export const TRUCK_TYPES = [
  { value: "FT14", label: "14 ft" },
  { value: "FT17", label: "17 ft" },
  { value: "FT19", label: "19 ft" },
  { value: "FT20_CONTAINER", label: "20 ft container" },
  { value: "FT32_SINGLE_AXLE", label: "32 ft single axle" },
  { value: "FT32_MULTI_AXLE", label: "32 ft multi axle" },
  { value: "TRAILER", label: "Trailer" },
] as const;

export type TruckTypeValue = (typeof TRUCK_TYPES)[number]["value"];
export const TRUCK_TYPE_VALUES = TRUCK_TYPES.map((t) => t.value) as [TruckTypeValue, ...TruckTypeValue[]];

export function truckLabel(v: string | null | undefined): string {
  return TRUCK_TYPES.find((t) => t.value === v)?.label ?? "—";
}
