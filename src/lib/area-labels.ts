// The menu's four area words, on their own with no imports, so the page shell can show a page's area in its eyebrow
// without loading the menu (which reads which screens are switched on). navigation.ts builds the menu from these.
export type AreaKey = "today" | "people" | "properties" | "marketing";

export const AREA_LABELS: Record<AreaKey, string> = {
  today: "Today",
  people: "People",
  properties: "Properties",
  marketing: "Marketing",
};
