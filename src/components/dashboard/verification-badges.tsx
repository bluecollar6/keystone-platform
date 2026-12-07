"use client";

import { useQuery, useMutation, useAction } from "convex/react";
import { api as _api } from "../../../convex/_generated/api";
import { type Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  getVerificationColor,
  getVerificationLabel,
  canReceiveSms,
  getLineTypeLabel,
} from "@/lib/verification";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type VerificationField =
  | "primaryEmail"
  | "spouseEmail"
  | "primaryPhone"
  | "spousePhone";

interface VerificationBadgesProps {
  contactId: Id<"contacts">;
  contact: {
    primaryEmail?: string;
    spouseEmail?: string;
    primaryPhone?: string;
    spousePhone?: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [key: string]: any;
  };
}

export function VerificationBadges({
  contactId,
  contact,
}: VerificationBadgesProps) {
  const verifications = useQuery(api.verification.getForContact, {
    contactId,
  });
  const requestVerification = useMutation(api.verification.requestVerification);
  const verifyEmail = useAction(api.verificationActions.verifyEmail);
  const verifyPhone = useAction(api.verificationActions.verifyPhone);

  const getResult = (field: VerificationField) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    verifications?.find((v: any) => v.field === field);

  const handleVerify = async (field: VerificationField) => {
    const value = contact[field];
    if (!value) return;

    // Create pending record
    const result = await requestVerification({ contactId, field });

    // Trigger async verification
    const isEmail = field === "primaryEmail" || field === "spouseEmail";
    try {
      if (isEmail) {
        await verifyEmail({
          contactId,
          field: field as "primaryEmail" | "spouseEmail",
          email: result.value,
        });
      } else {
        await verifyPhone({
          contactId,
          field: field as "primaryPhone" | "spousePhone",
          phone: result.value,
        });
      }
    } catch {
      // Error will be visible via the verification result status
    }
  };

  const allFields: {
    field: VerificationField;
    label: string;
    value?: string;
  }[] = [
    { field: "primaryEmail" as const, label: "Primary Email", value: contact.primaryEmail },
    { field: "spouseEmail" as const, label: "Household email", value: contact.spouseEmail },
    { field: "primaryPhone" as const, label: "Primary Phone", value: contact.primaryPhone },
    { field: "spousePhone" as const, label: "Household phone", value: contact.spousePhone },
  ];
  const fields = allFields.filter((f) => f.value);

  if (fields.length === 0) return null;

  return (
    <div className="border-t pt-8">
      <h3 className="text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        Verification Status
      </h3>
      <div className="mt-3 divide-y divide-border/70">
        {fields.map(({ field, label, value }) => {
          const result = getResult(field);
          const color = result
            ? getVerificationColor(result.status)
            : "gray";
          const statusLabel = result
            ? getVerificationLabel(result.status)
            : "Not verified";

          const colorClasses: Record<string, string> = {
            green: "bg-success-container text-success",
            red: "bg-error-container text-error",
            yellow: "bg-warning-container text-warning",
            gray: "bg-muted text-muted-foreground",
          };

          const dotClasses: Record<string, string> = {
            green: "bg-success",
            red: "bg-error",
            yellow: "bg-warning",
            gray: "bg-outline",
          };

          const isPhone =
            field === "primaryPhone" || field === "spousePhone";
          const showSmsWarning =
            isPhone &&
            result?.lineType &&
            !canReceiveSms(result.lineType);

          return (
            <div
              key={field}
              className="flex min-w-0 flex-wrap items-center gap-2 py-2 text-sm"
            >
              <span className="w-28 text-xs text-muted-foreground">
                {label}
              </span>
              <span className="min-w-0 break-all text-xs">{value}</span>
              <Badge className={`flex items-center gap-1.5 rounded-md ${colorClasses[color]}`}>
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${dotClasses[color]}`}
                />
                {statusLabel}
              </Badge>
              {result?.lineType && isPhone && (
                <Badge className="rounded-md bg-muted text-muted-foreground">
                  {getLineTypeLabel(result.lineType)}
                </Badge>
              )}
              {result?.carrier && (
                <span className="text-xs text-muted-foreground">
                  {result.carrier}
                </span>
              )}
              {showSmsWarning && (
                <Badge className="rounded-md bg-warning-container text-warning">
                  SMS won&apos;t work
                </Badge>
              )}
              {(!result || result.status !== "pending") && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-xs"
                  onClick={() => handleVerify(field)}
                >
                  {result ? "Re-verify" : "Verify"}
                </Button>
              )}
              {result?.verifiedAt && (
                <span className="text-xs text-muted-foreground">
                  {new Date(result.verifiedAt).toLocaleDateString()}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {verifications === undefined && (
        <p className="mt-2 text-xs text-muted-foreground">
          Loading verification status...
        </p>
      )}
    </div>
  );
}
