import "server-only";
import { cookies } from "next/headers";
import { LANG_COOKIE, translator, type Lang } from "./dict";

export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return v === "ar" ? "ar" : "en";
}

export async function getT() {
  return translator(await getLang());
}
