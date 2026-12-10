"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useEditAccess } from "@/hooks/use-edit-access";
import { DealForm } from "@/components/dashboard/deal-form";

export default function NewDealPage() {
  const access = useEditAccess();
  const router = useRouter();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        href="/dashboard/transactions"
        className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        Back to deals
      </Link>
      <h1 className="text-2xl text-primary">New deal</h1>
      {access === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading…
        </p>
      ) : access ? (
        <DealForm
          onSaved={(id) => {
            toast.success("Deal started.");
            router.push(`/dashboard/transactions/${id}`);
          }}
          onCancel={() => router.push("/dashboard/transactions")}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Only people who can edit can start a deal.</p>
      )}
    </div>
  );
}
