"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { createSession, deleteSession } from "@/lib/session";

export type AuthState = { error?: string; email?: string } | undefined;

const Credentials = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

// A real bcrypt hash of a random string, used to keep login timing constant
// whether or not the email exists.
const DUMMY_HASH = "$2b$12$wcmKdqk/YV25JCAeFGA1feg4gtEbs0FR.5AyaCqv5OXF5eSULpAg6";

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = Credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };

  const db = getDb();
  const existing = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, parsed.data.email));
  if (existing.length) return { error: "An account with that email already exists. Try logging in.", email };

  const units = formData.get("units") === "metric" ? "metric" : "imperial";
  const [user] = await db
    .insert(schema.users)
    .values({ email: parsed.data.email, passwordHash: await hashPassword(parsed.data.password), units })
    .returning({ id: schema.users.id });
  await createSession(user.id);
  redirect("/profiles/new");
}

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = Credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: "Invalid email or password.", email };

  const [user] = await getDb().select().from(schema.users).where(eq(schema.users.email, parsed.data.email));
  const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) return { error: "Invalid email or password.", email };

  await createSession(user.id);
  redirect("/dashboard");
}

export async function logout() {
  await deleteSession();
  redirect("/");
}
