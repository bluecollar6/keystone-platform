"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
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
    <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Upgrade Required</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <span aria-hidden="true" className="gold-rule" />
          <p className="font-display text-xl">{feature.name}</p>
          <p className="text-sm leading-6 text-muted-foreground">{feature.description}</p>
          <p className="border-t pt-3 text-sm text-muted-foreground">
            Available on{" "}
            <span className="font-medium capitalize text-gold-deep">{feature.minTier}</span>{" "}
            plan and above.
          </p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Maybe Later
          </Button>
          <Button onClick={onUpgrade}>Upgrade Now</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
