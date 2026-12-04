import { expect, it } from "vitest";
import { fillTemplateSample, TEMPLATE_VARIABLES } from "@/lib/template-variables";

it("fills every known variable, however often it appears", () => {
  expect(fillTemplateSample("Hi {{firstName}} {{lastName}}, {{firstName}}!")).toBe("Hi John Smith, John!");
  for (const token of Object.keys(TEMPLATE_VARIABLES)) {
    expect(fillTemplateSample(`<p>${token}</p>`)).not.toContain("{{");
  }
});

it("leaves unknown variables visible so the agent can spot a typo", () => {
  expect(fillTemplateSample("Hi {{firstNme}}")).toBe("Hi {{firstNme}}");
});
