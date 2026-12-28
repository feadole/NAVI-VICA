import type { DeviceAccount } from "./deviceAccountCore";

// Existing website data is scoped to its exact browser origin.
export const legacyAvailable = () => false;
export const loginAddress = (identifier: string) => identifier;
export function legacyError(_error: unknown) {
  return "To import your previous account, open the original web address in the same browser.";
}
export async function importPrevious(_identifier: string, _password: string, _newPassword?: string): Promise<DeviceAccount> {
  throw new Error(legacyError(null));
}
