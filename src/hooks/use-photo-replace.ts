"use client";

import { useCallback } from "react";
import { useMutation } from "convex/react";
import { makeSmallCopy } from "@/lib/image-resize";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

type ReplaceResult = { ok: true; removed: number; added: number } | { ok: false; message: string };

const STOPPED = "The upload stopped, so nothing was changed. Your photos are as they were. Try again.";

/**
 * Swap all of a property's photos for new files ("Use these instead"). Every
 * new file is uploaded first; the old photos are only replaced in one step at
 * the end, so a failure part way loses nothing and the new uploads are thrown
 * away. Never throws; anything that went wrong comes back as a sentence.
 */
export function usePhotoReplace() {
  const generateUploadUrl = useMutation(api.propertyPhotoReplace.generateUploadUrl);
  const replaceAll = useMutation(api.propertyPhotoReplace.replaceAll);
  const discardUploads = useMutation(api.propertyPhotoReplace.discardUploads);

  return useCallback(
    async (
      propertyId: Id<"properties">,
      files: File[],
      /** The photos the agent was shown when they chose to swap. If the property's photos differ by the end, nothing is swapped. */
      oldPhotoIds: Id<"propertyPhotos">[],
      onProgress: (message: string) => void,
    ): Promise<ReplaceResult> => {
      const stored: Id<"_storage">[] = [];
      const discard = () => (stored.length > 0 ? discardUploads({ propertyId, storageIds: stored }).catch(() => null) : null);
      /** One file to storage, or a refusal to say why there is nowhere to put it. */
      const store = async (body: Blob, type: string): Promise<Id<"_storage"> | { refused: string } | null> => {
        const place = await generateUploadUrl({ propertyId });
        if (!place.ok) return { refused: place.message };
        const response = await fetch(place.url, { method: "POST", headers: { "Content-Type": type }, body });
        if (!response.ok) return null;
        const id = ((await response.json()) as { storageId: Id<"_storage"> }).storageId;
        stored.push(id);
        return id;
      };

      try {
        const storageIds: Id<"_storage">[] = [];
        const smallStorageIds: (Id<"_storage"> | null)[] = [];
        for (const [index, file] of files.entries()) {
          onProgress(`Uploading ${index + 1} of ${files.length}…`);
          const original = await store(file, file.type);
          if (original === null || typeof original !== "string") {
            await discard();
            return {
              ok: false,
              message: original?.refused ?? `${file.name} did not upload, so nothing was changed. Your photos are as they were. Try again.`,
            };
          }
          // A reduced copy for the assistant. Losing it is harmless, so it never stops the swap.
          const small = await makeSmallCopy(file);
          const smallId = small ? await store(small, "image/jpeg").catch(() => null) : null;
          storageIds.push(original);
          smallStorageIds.push(typeof smallId === "string" ? smallId : null);
        }
        onProgress("Swapping the photos…");
        // The server throws its own refusals' uploads away.
        return await replaceAll({ propertyId, oldPhotoIds, storageIds, smallStorageIds });
      } catch {
        await discard();
        return { ok: false, message: STOPPED };
      }
    },
    [generateUploadUrl, replaceAll, discardUploads],
  );
}
