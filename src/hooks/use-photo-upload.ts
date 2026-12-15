"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useMutation } from "convex/react";
import { makeSmallCopy } from "@/lib/image-resize";
import { serverMessage } from "@/lib/server-message";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { MAX_PHOTO_BYTES, MAX_PHOTOS_PER_PROPERTY } from "../../convex/lib/propertyStages";

type UploadResult = { added: number; problems: string[] };

/** Photos uploaded before they are attached: a tab closed part-way keeps all but these few. */
export const PHOTOS_PER_ATTACH = 5;

/** addPhotos' words for a property that is full: past that, nothing more is uploaded. */
const FULL = `Only ${MAX_PHOTOS_PER_PROPERTY} photos fit on one property`;
/** generatePhotoUploadUrl's words when the house filled meanwhile: the same thing to say as FULL. */
const FULL_BEFORE_UPLOAD = `A property holds up to ${MAX_PHOTOS_PER_PROPERTY} photos`;

/**
 * The uploads running in this tab, by property, with their progress words. Kept outside any screen, so a property
 * page left and opened again mid-upload still knows its photos are on their way.
 */
const running = new Map<string, { words: string; upload: object }>();
const listeners = new Set<() => void>();
function setRunning(propertyId: string, upload: object, words: string | null) {
  const now = running.get(propertyId);
  if (words !== null) running.set(propertyId, { words, upload });
  // Only the upload that is running says it is over.
  else if (now?.upload === upload) running.delete(propertyId);
  else return;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The progress words of the upload running for this property in this tab, or null. */
export function useUploadProgress(propertyId: Id<"properties">): string | null {
  return useSyncExternalStore(
    subscribe,
    () => running.get(propertyId)?.words ?? null,
    () => null,
  );
}

/**
 * Upload listing photos to a property: the original, plus a reduced copy the
 * assistant reads. Never throws; anything that went wrong comes back as a
 * sentence the agent can read.
 *
 * Photos are attached five at a time as they upload, one attach at a time and in
 * order, so a tab closed part-way keeps what went in. For an upload that is not
 * interrupted, the result, the order and the words are those of one attach at
 * the end: the property's own refusals come after the upload's, as they did.
 * Leaving the screen within the app does not stop it, and useUploadProgress says
 * it is running until it ends, fails or stops.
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

      const upload = {};
      const progress = (words: string) => {
        setRunning(propertyId, upload, words);
        onProgress(words);
      };

      let storageIds: Id<"_storage">[] = [];
      let smallStorageIds: (Id<"_storage"> | null)[] = [];
      const store = async (body: Blob, type: string): Promise<Id<"_storage"> | null> => {
        const url = await generateUploadUrl({ propertyId });
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": type }, body });
        if (!response.ok) return null;
        return ((await response.json()) as { storageId: Id<"_storage"> }).storageId;
      };
      // What the property itself refused, said after the upload's own problems.
      const refused: string[] = [];
      let added = 0;
      let full = false;
      /** Attach what is waiting. Awaited before anything more is uploaded, so attaches never overlap. */
      const attach = async () => {
        if (storageIds.length === 0) return;
        const result = await addPhotos({ propertyId, storageIds, smallStorageIds });
        storageIds = [];
        smallStorageIds = [];
        refused.push(...result.rejected);
        added += result.added;
        full = result.rejected.includes(FULL);
      };
      try {
        for (const [index, file] of usable.entries()) {
          if (full) break;
          progress(`Uploading ${index + 1} of ${usable.length}…`);
          const storageId = await store(file, file.type);
          if (!storageId) {
            problems.push(`${file.name} did not upload.`);
            continue;
          }
          // A reduced copy for the assistant. Losing it is harmless, so it never fails the upload.
          const small = await makeSmallCopy(file);
          storageIds.push(storageId);
          smallStorageIds.push(small ? await store(small, "image/jpeg").catch(() => null) : null);
          if (storageIds.length === PHOTOS_PER_ATTACH) await attach();
        }
        await attach();
      } catch (error) {
        // The house filled meanwhile (another tab): said as the property says it, not as a drop.
        const filled = serverMessage(error, "").includes(FULL_BEFORE_UPLOAD);
        refused.push(filled ? FULL : "The upload stopped. Try again.");
      } finally {
        setRunning(propertyId, upload, null);
      }
      return { added, problems: [...new Set([...problems, ...refused])] };
    },
    [generateUploadUrl, addPhotos],
  );
}
