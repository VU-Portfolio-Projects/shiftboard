export type ActionResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

export const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export const scheduleTag = (businessId: string) => `schedule:${businessId}`;

export const SIGNED_OUT = "You are signed out. Sign in again to keep editing.";
export const BAD_INPUT = "That request was not valid. Refresh the page and try again.";
