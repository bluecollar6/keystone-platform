import { withRetry } from "./withRetry";

/** The error Resend returns (it does not throw) when it does not take an email. */
export type ResendError = {
  message: string;
  statusCode: number | null;
  name: string;
};

/**
 * Busy (429), down (5xx) or unreachable (no status): worth trying again.
 * Any other 4xx means the request itself was refused: trying again will not help.
 */
export function isTransientResendError(error: ResendError): boolean {
  const status = error.statusCode;
  return status === null || status === 429 || status >= 500;
}

class TransientResendFailure extends Error {
  constructor(readonly result: unknown) {
    // No status digits in the message, so withRetry does not treat it as permanent.
    super("Email service busy or unreachable");
  }
}

/**
 * Send through Resend with the same backoff as every other outside call.
 *
 * Resend reports a refused email in `result.error` instead of throwing, so
 * `withRetry` alone never retries it. Here a busy, down or unreachable
 * service is tried up to `maxAttempts` times (3 by default); a refusal is
 * returned at once. The last result is returned either way, so the caller
 * must check `result.error`.
 *
 * `idempotencyKey` names this one logical send and is passed on every
 * attempt. "Unreachable" also covers a connection that dropped after Resend
 * had already taken the email; with the same key Resend does not send it a
 * second time. Use a key that is stable for what is being sent (newsletter +
 * batch, enrollment + step), or a fresh random one for a single press.
 */
export async function sendWithRetry<R extends { error: ResendError | null }>(
  idempotencyKey: string,
  send: (requestOptions: { idempotencyKey: string }) => Promise<R>,
  options?: { maxAttempts?: number; baseDelayMs?: number },
): Promise<R> {
  try {
    return await withRetry(async () => {
      const result = await send({ idempotencyKey });
      if (result.error && isTransientResendError(result.error)) {
        throw new TransientResendFailure(result);
      }
      return result;
    }, options);
  } catch (error) {
    if (error instanceof TransientResendFailure) return error.result as R;
    throw error;
  }
}

/** Why an email did not go, in the groups the agent can act on. */
export type SendFailureKind = "busy" | "unreachable" | "not_set_up" | "refused";

export function sendFailureKind(error: ResendError): SendFailureKind {
  if (error.statusCode === 429) return "busy";
  if (isTransientResendError(error)) return "unreachable";
  if (error.statusCode === 401 || error.statusCode === 403) return "not_set_up";
  return "refused";
}

/** The "because …" part of every not-sent message, in plain words. */
export const NOT_SENT_BECAUSE: Record<SendFailureKind, string> = {
  busy: "too many emails went out at once",
  unreachable: "the email service could not be reached",
  not_set_up: "email sending is not set up for your account yet",
  refused: "the email service refused it",
};

const COMPOSE_NEXT_STEP: Record<SendFailureKind, string> = {
  busy: " Wait a minute, then press Send email again.",
  unreachable: " Try again in a few minutes.",
  not_set_up: "",
  refused: " Check the email address on this contact, then try again.",
};

/** Why an email was not sent, in words the agent can act on. */
export function notSentMessage(kind: SendFailureKind): string {
  return `The email was not sent because ${NOT_SENT_BECAUSE[kind]}.${COMPOSE_NEXT_STEP[kind]}`;
}
export const emailNotSentMessage = (error: ResendError) => notSentMessage(sendFailureKind(error));
