import { describe, expect, it } from "vitest";
import {
  PROPERTY_STAGES,
  PROPERTY_STEPS,
  STAGE_BLURBS,
  STAGE_LABELS,
  isManualStep,
  nextStage,
  nextStep,
  stageProgress,
  stepsFor,
  type PropertySnapshot,
} from "../../convex/lib/propertyStages";

const empty: PropertySnapshot = { stage: "prospect", photoCount: 0, photosReadCount: 0 };

describe("property stages", () => {
  it("gives every stage a label, a blurb and at least one step", () => {
    for (const stage of PROPERTY_STAGES) {
      expect(STAGE_LABELS[stage]).toBeTruthy();
      expect(STAGE_BLURBS[stage]).toBeTruthy();
      expect(PROPERTY_STEPS.some((step) => step.stage === stage)).toBe(true);
    }
  });

  it("uses each step key once", () => {
    const keys = PROPERTY_STEPS.map((step) => step.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("walks the stages in order and stops after closed", () => {
    expect(nextStage("prospect")).toBe("prep");
    expect(nextStage("under_contract")).toBe("closed");
    expect(nextStage("closed")).toBeNull();
  });

  it("marks automatic steps from the data, not from ticks", () => {
    const ticked = stepsFor({ ...empty, completedSteps: ["seller_linked", "price_set"] });
    expect(ticked.find((s) => s.key === "seller_linked")?.done).toBe(false);
    const real = stepsFor({ ...empty, sellerContactId: "c1", listPrice: 450000 });
    expect(real.find((s) => s.key === "seller_linked")?.done).toBe(true);
    expect(real.find((s) => s.key === "price_set")?.done).toBe(true);
    expect(isManualStep("seller_linked")).toBe(false);
    expect(isManualStep("agreement_signed")).toBe(true);
    expect(isManualStep("not_a_step")).toBe(false);
  });

  it("marks manual steps from ticks", () => {
    const steps = stepsFor({ ...empty, completedSteps: ["agreement_signed"] });
    expect(steps.find((s) => s.key === "agreement_signed")).toMatchObject({ done: true, manual: true });
  });

  it("counts photos as read only when every photo has been read", () => {
    const prep = (photoCount: number, photosReadCount: number) =>
      stepsFor({ stage: "prep", photoCount, photosReadCount }).find((s) => s.key === "photos_read")?.done;
    expect(prep(0, 0)).toBe(false);
    expect(prep(10, 9)).toBe(false);
    expect(prep(10, 10)).toBe(true);
  });

  it("needs all three facts, and ignores a blank description", () => {
    const facts = (p: Partial<PropertySnapshot>) =>
      stepsFor({ stage: "prep", photoCount: 0, photosReadCount: 0, ...p });
    expect(facts({ beds: 3, baths: 2 }).find((s) => s.key === "facts_filled")?.done).toBe(false);
    expect(facts({ beds: 3, baths: 2, sqft: 1800 }).find((s) => s.key === "facts_filled")?.done).toBe(true);
    expect(facts({ description: "   " }).find((s) => s.key === "description_approved")?.done).toBe(false);
  });

  it("suggests a step the app can help with before one that is not built yet", () => {
    // Seller and price are set, so the open steps are comps (not built) and the agreement.
    const step = nextStep({ ...empty, sellerContactId: "c1", listPrice: 1 });
    expect(step?.key).toBe("agreement_signed");
  });

  it("falls back to a not-yet-built step, then to nothing when the stage is complete", () => {
    // Marketing has real tools now: the video, the flyer and the posts come before anything not yet built.
    const marketing: PropertySnapshot = { stage: "marketing", photoCount: 0, photosReadCount: 0 };
    expect(nextStep(marketing)).toMatchObject({ key: "video_ready", tool: "video", comingSoon: false });
    const made: PropertySnapshot = { ...marketing, video: { filmStorageId: "f" }, socialPosts: {}, completedSteps: ["flyer_ready"] };
    expect(nextStep(made)?.comingSoon).toBe(true);
    const done = PROPERTY_STEPS.filter((s) => s.stage === "closed").map((s) => s.key);
    const closed: PropertySnapshot = { stage: "closed", photoCount: 0, photosReadCount: 0, completedSteps: done };
    expect(nextStep(closed)).toBeNull();
    expect(stageProgress(closed)).toEqual({ done: done.length, total: done.length });
  });
});
