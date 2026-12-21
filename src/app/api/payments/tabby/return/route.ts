import { redirectTo, route } from "@/lib/http";
import { tabbyReturn } from "@/modules/payments/collections";

/**
 * Tabby sends the browser back here (success / cancel / failure). No session needed: the redirect itself changes
 * nothing — we re-read the payment from Tabby and then show the agency its load page (which checks login).
 */
export const GET = route(async (req) => {
  const url = new URL(req.url);
  const next = await tabbyReturn(url.searchParams.get("c") ?? "", url.searchParams.get("r") ?? "");
  return redirectTo(next);
});
