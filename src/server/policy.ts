// Access policy for bills endpoints (5.8), extracted so it can be tested
// directly. Used by /api/bills and /api/bills/[billId].
import { ApiError } from "./api";
import type { HouseSession } from "./sessions";

export type BillsListResult =
  | { allowed: true; includeMembers: boolean }
  | { allowed: false };

// The bill list requires a claimed name (or manager). Non-managers get
// label, type, amount only: members and shares are stripped by the route.
export function billsListPolicy(session: HouseSession): BillsListResult {
  if (!session.personId && !session.isManager) {
    return { allowed: false };
  }
  return { allowed: true, includeMembers: session.isManager };
}

// Bill detail (members and shares) is manager-only.
export function billDetailPolicy(session: HouseSession): boolean {
  return session.isManager;
}

export function refuseUnclaimed(session: HouseSession): void {
  if (!session.personId && !session.isManager) {
    throw new ApiError(403, "NO_NAME", "Pick your name first");
  }
}
