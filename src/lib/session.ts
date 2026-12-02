import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { SESSION_TTL_SECONDS, signSession, verifySession } from "./auth";

const COOKIE = "fw_session";

function secret() {
  return process.env.SESSION_SECRET ?? "";
}

export async function createSession(userId: string) {
  const token = await signSession(userId, secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function deleteSession() {
  (await cookies()).delete(COOKIE);
}

export async function getUserId(): Promise<string | null> {
  return verifySession((await cookies()).get(COOKIE)?.value, secret());
}

/**
 * Data Access Layer entry point: returns the signed-in user or redirects to /login.
 * Wrapped in React cache() so multiple components in one request share one lookup.
 */
export const requireUser = cache(async () => {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  const [user] = await getDb().select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!user) redirect("/login");
  return user;
});

/** Like requireUser, but returns null instead of redirecting (for public pages). */
export const getCurrentUser = cache(async () => {
  const userId = await getUserId();
  if (!userId) return null;
  const [user] = await getDb().select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  return user ?? null;
});
