import { PLATFORM_NAME } from "@/lib/constants";
import { Button } from "@/components/ui/button";

export default function MarketingHome() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-8 px-6 py-24 text-center">
      <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
        {PLATFORM_NAME}
      </h1>
      <p className="max-w-2xl text-lg text-muted-foreground">
        The all-in-one real estate platform — CRM, branded website, IDX search,
        transaction management, and automated marketing under your own brand.
      </p>
      <div className="flex gap-4">
        <Button size="lg">Start Free Trial</Button>
        <Button variant="outline" size="lg">
          Learn More
        </Button>
      </div>
    </div>
  );
}
