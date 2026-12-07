import { PersonalizeForm } from "@/components/dashboard/personalize-form";

export default async function PersonalizePage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  // "?show=design" opens that part first; the flyer and picture posts link this way.
  const { show } = await searchParams;
  return <PersonalizeForm show={typeof show === "string" ? show : undefined} />;
}
