import { describe, expect, it } from "vitest";
import { checklistSteps, progress } from "./checklist";

describe("checklistSteps", () => {
  it("ticks only what the record shows", () => {
    const s = checklistSteps({ funded: true, trades: 2, crews: 0, agentsHired: 1, devices: 0 });
    expect(s.filter((x) => x.done).map((x) => x.key)).toEqual(["fund", "trade", "agent"]);
    expect(progress(s)).toEqual({ done: 3, total: 5 });
  });
  it("leaves a step open when its fact could not be read", () => {
    const s = checklistSteps({ funded: null, trades: null, crews: null, agentsHired: null, devices: null });
    expect(s.every((x) => !x.done)).toBe(true);
  });
});
