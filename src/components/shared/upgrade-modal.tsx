"use client";

import { Button } from "@/components/ui/button";
import { GATED_FEATURES } from "@/lib/feature-gates";

interface UpgradeModalProps {
  featureKey: string;
  onUpgrade: () => void;
  onClose: () => void;
}

export function UpgradeModal({
  featureKey,
  onUpgrade,
  onClose,
}: UpgradeModalProps) {
  const feature = GATED_FEATURES[featureKey];
  if (!feature) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-lg bg-background p-6 shadow-lg">
        <h2 className="text-xl font-bold">Upgrade Required</h2>
        <h3 className="mt-1 text-lg font-medium">{feature.name}</h3>
        <p className="mt-3 text-muted-foreground">{feature.description}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Available on{" "}
          <span className="font-medium capitalize">{feature.minTier}</span>{" "}
          plan and above.
        </p>
        <div className="mt-6 flex gap-2">
          <Button onClick={onUpgrade}>Upgrade Now</Button>
          <Button variant="ghost" onClick={onClose}>
            Maybe Later
          </Button>
        </div>
      </div>
    </div>
  );
}
