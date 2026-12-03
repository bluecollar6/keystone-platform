"use client";

import { use } from "react";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";

export default function PropertyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <PropertyWorkspace key={id} id={id as Id<"properties">} />;
}
