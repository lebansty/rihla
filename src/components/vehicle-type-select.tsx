"use client";
import { Select } from "@/components/ui/primitives";
import { VEHICLE_GROUPS } from "@/modules/fleet/vehicleTypes";

/** The vehicle catalogue as a native select, grouped by size (1 Ton … Crane). */
export function VehicleTypeSelect({ value, onChange, id, placeholder = "Choose a vehicle type", disabled, testId }: { value: string; onChange: (v: string) => void; id?: string; placeholder?: string; disabled?: boolean; testId?: string }) {
  return (
    <Select id={id} value={value} disabled={disabled} data-testid={testId} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>
        {placeholder}
      </option>
      {VEHICLE_GROUPS.map((g) => (
        <optgroup key={g.group} label={g.group}>
          {g.types.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}
