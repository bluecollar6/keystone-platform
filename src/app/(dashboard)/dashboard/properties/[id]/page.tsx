"use client";

import { use } from "react";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";

export default function PropertyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ show?: string | string[]; for?: string | string[] }>;
}) {
  const { id } = use(params);
  // "?show=flyer" opens that tool straight away; the Content page links this way. "&for=price_change" (from the
  // price list) starts Social posts' picture maker on a price change; nothing else is taken.
  const { show, for: occasion } = use(searchParams);
  return (
    <PropertyWorkspace
      key={id}
      id={id as Id<"properties">}
      show={typeof show === "string" ? show : undefined}
      forPriceChange={occasion === "price_change"}
    />
  );
}
