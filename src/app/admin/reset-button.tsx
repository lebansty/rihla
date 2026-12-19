"use client";
import { RotateCcw } from "lucide-react";
import { ActionButton } from "@/components/actions";

export function ResetDemoButton() {
  return (
    <ActionButton endpoint="/api/admin/reset" variant="outline" confirm="Wipe all data and re-seed the demo? This cannot be undone." onDone={() => alert("Demo data has been reset.")}>
      <RotateCcw /> Reset demo
    </ActionButton>
  );
}
