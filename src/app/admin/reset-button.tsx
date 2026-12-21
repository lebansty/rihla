"use client";
import { RotateCcw } from "lucide-react";
import { ActionButton } from "@/components/actions";

export function ResetDemoButton() {
  return (
    <ActionButton endpoint="/api/admin/reset" variant="outline" confirm="Reset the demo? All loads, trips, bids and payments are deleted (for everyone) and the demo accounts are re-created. Accounts people signed up for themselves are kept. This cannot be undone." onDone={() => alert("Demo data has been reset. Signed-up accounts were kept.")}>
      <RotateCcw /> Reset demo
    </ActionButton>
  );
}
