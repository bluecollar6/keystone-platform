import { Suspense } from "react";
import { PropertiesList } from "@/components/dashboard/properties-list";

export default function PropertiesPage() {
  // The list reads the address (?new=true opens the add form), which Next asks to sit inside a Suspense boundary.
  return (
    <Suspense fallback={<p role="status" className="mx-auto max-w-4xl text-sm text-muted-foreground">Loading your properties…</p>}>
      <PropertiesList />
    </Suspense>
  );
}
