import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeRules, findWindows, relaxRules, type HourForecast, type Rules } from "./rules";

type Fixture = {
  defaults: Rules;
  cases: {
    name: string;
    rules: Partial<Rules>;
    hours: [string, number, number, number, number, number][];
    expected: { localDate: string; start: string; end: string; features?: Record<string, number> }[];
  }[];
  relax: { rules: Partial<Rules>; expected: Partial<Rules> };
};

// Same file the Python worker tests use, so both matchers must agree.
const fixtures: Fixture = JSON.parse(readFileSync("shared/fixtures/matching.json", "utf-8"));

const toHour = ([time, temp, wind, precipProb, cloud, humidity]: Fixture["cases"][number]["hours"][number]): HourForecast => ({
  time, temp, wind, precipProb, cloud, humidity,
});

describe("findWindows (shared fixtures)", () => {
  for (const c of fixtures.cases) {
    it(c.name, () => {
      const windows = findWindows({ ...fixtures.defaults, ...c.rules }, c.hours.map(toHour));
      expect(windows.map((w) => ({ localDate: w.localDate, start: w.start, end: w.end }))).toEqual(
        c.expected.map(({ localDate, start, end }) => ({ localDate, start, end })),
      );
      c.expected.forEach((e, i) => {
        if (e.features) expect(windows[i].features).toEqual(e.features);
      });
    });
  }
});

describe("relaxRules", () => {
  it("widens limits and clamps them to valid ranges", () => {
    const relaxed = relaxRules({ ...fixtures.defaults, ...fixtures.relax.rules });
    expect(relaxed).toMatchObject(fixtures.relax.expected);
    expect(relaxRules(fixtures.defaults).tempMin).toBeNull();
  });
});

describe("describeRules", () => {
  it("summarises rules in the user's units", () => {
    const rules: Rules = { ...fixtures.defaults, tempMin: 15, tempMax: 24, windMax: 24, days: [0, 6], hourStart: 6, hourEnd: 12 };
    expect(describeRules(rules, "imperial")).toBe("59°F–75°F · wind ≤ 15 mph · Sun, Sat, 6am–12pm · for 2+ h");
    expect(describeRules(rules, "metric")).toContain("15°C–24°C");
  });
});
