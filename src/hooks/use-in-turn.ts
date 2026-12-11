"use client";

import { useRef } from "react";
import { toast } from "sonner";
import { serverMessage } from "@/lib/server-message";

/**
 * Runs changes one after another, in the order they were made: one made while another is still saving waits for it
 * and is never dropped. A refusal is shown in plain words, and the next still runs. Resolves to whether it was saved.
 */
export function useInTurn() {
  const last = useRef<Promise<unknown>>(Promise.resolve());
  return function inTurn(work: () => Promise<unknown>, fallback: string): Promise<boolean> {
    const mine = last.current.then(async () => {
      try {
        await work();
        return true;
      } catch (cause) {
        toast.error(serverMessage(cause, fallback));
        return false;
      }
    });
    last.current = mine;
    return mine;
  };
}
