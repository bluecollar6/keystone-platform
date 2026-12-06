"use client";

import { use } from "react";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";

export default function PropertyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ show?: string | string[] }>;
}) {
  const { id } = use(params);
  // "?show=flyer" opens that tool straight away; the Content page links this way.
  const { show } = use(searchParams);
  return <PropertyWorkspace key={id} id={id as Id<"properties">} show={typeof show === "string" ? show : undefined} />;
}
