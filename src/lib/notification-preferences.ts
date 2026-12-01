const KEYS = {
  registered: "rp:notifications:v1:registered",
  dismissed: "rp:notifications:v1:dismissed",
} as const;

const LEGACY_KEYS = {
  registered: "rp_sw_registered",
  dismissed: "rp_notification_prompt_dismissed",
} as const;

type Preference = keyof typeof KEYS;

/** Browser storage is optional: private mode and policy restrictions can deny it. */
export function readNotificationPreference(preference: Preference): boolean {
  try {
    const current = localStorage.getItem(KEYS[preference]);
    if (current !== null) return current === "true";
    const legacy = localStorage.getItem(LEGACY_KEYS[preference]);
    if (legacy === "true") {
      // A blocked migration write must not lose the existing preference.
      writeNotificationPreference(preference);
      return true;
    }
  } catch {
    // Fall back to the component's in-memory behavior.
  }
  return false;
}

export function writeNotificationPreference(preference: Preference): void {
  try {
    localStorage.setItem(KEYS[preference], "true");
  } catch {
    // Persisting a prompt preference must not break notification registration.
  }
}
