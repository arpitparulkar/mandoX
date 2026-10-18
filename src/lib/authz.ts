import { getSessionUserId } from "@/lib/session";

export async function requireSessionUser(): Promise<string> {
  const userId = await getSessionUserId();
  if (!userId) throw new Error("UNAUTHENTICATED");
  return userId;
}
