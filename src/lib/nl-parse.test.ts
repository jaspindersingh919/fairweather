import { describe, expect, it } from "vitest";
import { normalizeClaudeOutput, parseWithKeywords } from "./nl-parse";

describe("parseWithKeywords", () => {
  it("parses a typical running request in °F", () => {
    const r = parseWithKeywords("Sunny, 60-75°F and not windy on weekend mornings for a run in Chicago", "imperial");
    expect(r.rules).toMatchObject({
      tempMin: 15.6,
      tempMax: 23.9,
      windMax: 24,
      cloudMax: 30,
      days: [0, 6],
      hourStart: 6,
      hourEnd: 12,
      minDuration: 1,
    });
    expect(r.location).toBe("Chicago");
    expect(r.source).toBe("keywords");
  });

  it("handles 'above X' with Celsius and evenings", () => {
    const r = parseWithKeywords("dry evenings above 18C", "imperial");
    expect(r.rules).toMatchObject({ tempMin: 18, tempMax: null, precipProbMax: 20, hourStart: 17, hourEnd: 21 });
  });

  it("defaults to the user's units when none are given", () => {
    expect(parseWithKeywords("over 20 degrees", "metric").rules.tempMin).toBe(20);
    expect(parseWithKeywords("over 68 degrees", "imperial").rules.tempMin).toBe(20);
  });

  it("leaves unmentioned conditions empty", () => {
    const r = parseWithKeywords("tell me about nice days", "imperial");
    expect(r.rules).toMatchObject({ tempMin: null, tempMax: null, windMax: null, precipProbMax: null, days: [] });
  });
});

describe("normalizeClaudeOutput", () => {
  const base = {
    name: "Hike", location: null, tempUnit: "F" as const, tempMin: 50, tempMax: 70, windUnit: "mph" as const,
    windMax: 10, precipProbMax: 20, cloudMin: null, cloudMax: 150, humidityMax: null,
    days: [6, 0, 6, 9], hourStart: 8, hourEnd: 5, minDuration: 40, note: null,
  };

  it("converts to metric and clamps out-of-range values", () => {
    const r = normalizeClaudeOutput(base);
    expect(r).toEqual({
      tempMin: 10, tempMax: 21.1, windMax: 16.1, precipProbMax: 20, cloudMin: null, cloudMax: 100,
      humidityMax: null, days: [0, 6], hourStart: 8, hourEnd: 9, minDuration: 12,
    });
  });
});
