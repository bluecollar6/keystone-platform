import { expect, it } from "vitest";
import { fillTemplatePreview, TEMPLATE_VARIABLES } from "@/lib/template-variables";

const sam = { agentName: "Sam Agent", agentPhone: "", agentEmail: "sam@example.test", companyName: "Sam & Co" };

it("fills every known variable, however often it appears", () => {
  expect(fillTemplatePreview("Hi {{firstName}} {{lastName}}, {{firstName}}!", sam, "text")).toBe("Hi John Smith, John!");
  for (const token of Object.keys(TEMPLATE_VARIABLES)) {
    expect(fillTemplatePreview(`<p>${token}</p>`, sam, "html")).not.toContain("{{");
  }
});

it("signs with the agent's own details, never a made-up name or phone, also while they load", () => {
  const text = "{{agentName}} {{agentPhone}} {{companyName}}";
  expect(fillTemplatePreview(text, sam, "text")).toBe("Sam Agent  Sam & Co");
  expect(fillTemplatePreview(text, sam, "html")).toBe("Sam Agent  Sam &amp; Co");
  expect(fillTemplatePreview(text, undefined, "text")).toBe("… … …");
});

it("leaves unknown variables visible so the agent can spot a typo", () => {
  expect(fillTemplatePreview("Hi {{firstNme}}", sam, "text")).toBe("Hi {{firstNme}}");
});
