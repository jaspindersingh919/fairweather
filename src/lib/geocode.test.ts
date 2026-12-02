import { describe, expect, it } from "vitest";
import { pickPlace, splitQuery, type GeoResult } from "./geocode";

const r = (name: string, admin1: string, country: string, code: string, population: number): GeoResult => ({
  name, admin1, country, country_code: code, population, latitude: 0, longitude: 0, timezone: "UTC",
});

// Real ordering returned by Open-Meteo for "Saint John": the small Kansas town comes first.
const SAINT_JOHN = [
  r("Saint John", "Kansas", "United States", "US", 1295),
  r("Saint John", "Indiana", "United States", "US", 14850),
  r("Saint John", "New Brunswick", "Canada", "CA", 71808),
  r("Saint John", "Washington", "United States", "US", 537),
];

describe("pickPlace", () => {
  it("understands province and state abbreviations", () => {
    expect(pickPlace(SAINT_JOHN, "NB")?.admin1).toBe("New Brunswick");
    expect(pickPlace(SAINT_JOHN, "in")?.admin1).toBe("Indiana");
    expect(pickPlace(SAINT_JOHN, "N.B.")?.admin1).toBe("New Brunswick");
  });

  it("matches full names, countries and multi-part hints", () => {
    expect(pickPlace(SAINT_JOHN, "New Brunswick")?.country).toBe("Canada");
    expect(pickPlace(SAINT_JOHN, "Canada")?.admin1).toBe("New Brunswick");
    expect(pickPlace(SAINT_JOHN, "NB, Canada")?.admin1).toBe("New Brunswick");
    expect(pickPlace(SAINT_JOHN, "usa")?.admin1).toBe("Indiana"); // most populous US match
  });

  it("prefers the most populous place when there is no hint", () => {
    expect(pickPlace(SAINT_JOHN, "")?.admin1).toBe("New Brunswick");
  });

  it("returns null instead of guessing when the hint matches nothing", () => {
    expect(pickPlace(SAINT_JOHN, "Ontario")).toBeNull();
    expect(pickPlace([], "")).toBeNull();
  });
});

describe("splitQuery", () => {
  it("splits on commas, or tries trailing words as a region", () => {
    expect(splitQuery("Saint John, NB")).toEqual([["Saint John", "NB"]]);
    expect(splitQuery("saint  john nb")).toEqual([
      ["saint john nb", ""],
      ["saint john", "nb"],
      ["saint", "john nb"],
    ]);
    expect(splitQuery("Paris")).toEqual([["Paris", ""]]);
    expect(splitQuery("  ")).toEqual([]);
  });
});
