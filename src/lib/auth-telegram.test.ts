import { describe, expect, it } from "vitest";
import { hashPassword, signSession, verifyPassword, verifySession } from "./auth";
import { formatLocalWindow } from "./format";
import { formToRules, rulesToForm } from "./rules-form";
import { DEFAULT_RULES } from "./rules";
import { parseUpdate } from "./telegram";

const SECRET = "x".repeat(40);

describe("auth", () => {
  it("hashes and verifies passwords", async () => {
    const hash = await hashPassword("correct horse");
    expect(hash).not.toContain("correct horse");
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  }, 20_000);

  it("round-trips sessions and rejects tampering", async () => {
    const token = await signSession("user-123", SECRET);
    expect(await verifySession(token, SECRET)).toBe("user-123");
    expect(await verifySession(token, "y".repeat(40))).toBeNull();
    expect(await verifySession(token.slice(0, -2) + "aa", SECRET)).toBeNull();
    expect(await verifySession(undefined, SECRET)).toBeNull();
  });

  it("refuses short secrets", async () => {
    await expect(signSession("u", "short")).rejects.toThrow();
  });
});

describe("telegram parseUpdate", () => {
  const alertId = "3f2b8c1e-1234-4abc-9def-0123456789ab";

  it("recognises link tokens", () => {
    expect(parseUpdate({ message: { chat: { id: 42 }, text: "/start abcdefghijklmnop_123" } })).toEqual({
      kind: "link", chatId: "42", token: "abcdefghijklmnop_123",
    });
    expect(parseUpdate({ message: { chat: { id: 42 }, text: "/start" } })).toEqual({ kind: "start", chatId: "42" });
  });

  it("recognises feedback buttons and rejects junk", () => {
    const cb = (data: string) => ({ callback_query: { id: "c1", data, message: { chat: { id: 7 }, message_id: 99 } } });
    expect(parseUpdate(cb(`fb:${alertId}:-1`))).toMatchObject({ kind: "feedback", alertId, value: -1, chatId: "7" });
    expect(parseUpdate(cb(`fb:not-a-uuid:1`))).toEqual({ kind: "ignore" });
    expect(parseUpdate(cb(`fb:${alertId}:5`))).toEqual({ kind: "ignore" });
    expect(parseUpdate({ message: { chat: { id: 1 }, text: "hello" } })).toEqual({ kind: "ignore" });
  });
});

describe("rule form conversion", () => {
  it("round-trips imperial values", () => {
    const fd = new FormData();
    Object.entries({ tempMin: "60", tempMax: "75", windMax: "15", hourStart: "6", hourEnd: "12", minDuration: "2" }).forEach(
      ([k, v]) => fd.set(k, v),
    );
    fd.append("days", "6");
    fd.append("days", "0");
    const rules = formToRules(fd, "imperial");
    expect(rules).toMatchObject({ tempMin: 15.6, tempMax: 23.9, windMax: 24.1, days: [0, 6] });
    expect(rulesToForm(rules, "imperial")).toMatchObject({ tempMin: "60", tempMax: "75", windMax: "15" });
  });

  it("rejects contradictory input", () => {
    const fd = new FormData();
    fd.set("tempMin", "80");
    fd.set("tempMax", "60");
    expect(() => formToRules(fd, "imperial")).toThrow(/above the maximum/);
    const fd2 = new FormData();
    fd2.set("hourStart", "12");
    fd2.set("hourEnd", "9");
    expect(() => formToRules(fd2, "imperial")).toThrow(/end time/);
    expect(rulesToForm(DEFAULT_RULES, "metric").tempMin).toBe("");
  });
});

describe("formatLocalWindow", () => {
  it("formats windows including ones ending at midnight", () => {
    expect(formatLocalWindow("2026-12-05T08:00", "2026-12-05T11:00")).toBe("Sat Dec 5, 8am–11am");
    expect(formatLocalWindow("2026-12-05T21:00", "2026-12-06T00:00")).toBe("Sat Dec 5, 9pm–midnight");
  });
});

describe("mergeParsed", () => {
  it("keeps hand-set days and hours when the description only mentions sun", async () => {
    const { mergeParsed } = await import("./rules-form");
    const current = { ...rulesToForm(DEFAULT_RULES, "metric"), days: [4, 5], hourStart: 9, hourEnd: 17 };
    const parsed = rulesToForm({ ...DEFAULT_RULES, cloudMax: 30 }, "metric");
    const merged = mergeParsed(current, parsed);
    expect(merged).toMatchObject({ cloudMax: "30", days: [4, 5], hourStart: 9, hourEnd: 17, tempMin: "" });
  });
});
