"use client";

import { useCallback } from "react";
import { useMutation } from "convex/react";
import { makeSmallCopy } from "@/lib/image-resize";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { MAX_PHOTO_BYTES } from "../../convex/lib/propertyStages";

type UploadResult = { added: number; problems: string[] };

/**
 * Upload listing photos to a property: the original, plus a reduced copy the
 * assistant reads. Never throws; anything that went wrong comes back as a
 * sentence the agent can read.
 */
export function usePhotoUpload() {
  const generateUploadUrl = useMutation(api.properties.generatePhotoUploadUrl);
  const addPhotos = useMutation(api.properties.addPhotos);

  return useCallback(
    async (
      propertyId: Id<"properties">,
      files: File[],
      room: number,
      onProgress: (message: string) => void,
    ): Promise<UploadResult> => {
      const problems: string[] = [];
      const usable = files.filter((file) => {
        if (!file.type.startsWith("image/")) problems.push(`${file.name} is not an image.`);
        else if (file.size > MAX_PHOTO_BYTES) problems.push(`${file.name} is larger than 25 MB.`);
        else return true;
        return false;
      });
      if (usable.length > room) {
        problems.push(`Only ${room} more ${room === 1 ? "photo fits" : "photos fit"} on this property.`);
        usable.length = Math.max(room, 0);
      }

      const storageIds: Id<"_storage">[] = [];
      const smallStorageIds: (Id<"_storage"> | null)[] = [];
      const store = async (body: Blob, type: string): Promise<Id<"_storage"> | null> => {
        const url = await generateUploadUrl({ propertyId });
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": type }, body });
        if (!response.ok) return null;
        return ((await response.json()) as { storageId: Id<"_storage"> }).storageId;
      };
      let added = 0;
      try {
        for (const [index, file] of usable.entries()) {
          onProgress(`Uploading ${index + 1} of ${usable.length}…`);
          const storageId = await store(file, file.type);
          if (!storageId) {
            problems.push(`${file.name} did not upload.`);
            continue;
          }
          // A reduced copy for the assistant. Losing it is harmless, so it never fails the upload.
          const small = await makeSmallCopy(file);
          storageIds.push(storageId);
          smallStorageIds.push(small ? await store(small, "image/jpeg").catch(() => null) : null);
        }
        if (storageIds.length > 0) {
          const result = await addPhotos({ propertyId, storageIds, smallStorageIds });
          problems.push(...result.rejected);
          added = result.added;
        }
      } catch {
        problems.push("The upload stopped. Try again.");
      }
      return { added, problems: [...new Set(problems)] };
    },
    [generateUploadUrl, addPhotos],
  );
}
