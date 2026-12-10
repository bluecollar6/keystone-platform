"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { serverMessage } from "@/lib/server-message";

/**
 * Runs one change at a time: a second press while the first is still saving does nothing, and a refusal is shown in
 * plain words. Resolves to whether it was saved.
 */
export function useRun() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  async function run(work: () => Promise<unknown>, fallback: string): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    try {
      await work();
      return true;
    } catch (cause) {
      toast.error(serverMessage(cause, fallback));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, run };
}
