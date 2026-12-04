// View-as tests (demo only): while viewing as someone, readSession
// returns the viewed person with isManager=false, so every manager
// endpoint returns 403. A non-demo house ignores the field entirely.
// readSession reads cookies, so its swap logic is extracted and tested
// directly; the manager-403 behaviour follows from the HouseSession the
// routes receive.
import { describe, expect, it } from "vitest";
import { sessionView } from "../../src/server/sessions";

// A pure view of the session row, as readSession computes it.
type Row = {
  id: string;
  house_id: string;
  person_id: string | null;
  is_manager: boolean;
  view_as: string | null;
  isDemo: boolean;
  expires_at: Date;
};

const row = (over: Partial<Row>): Row => ({
  id: "s1",
  house_id: "h1",
  person_id: "manager-person",
  is_manager: true,
  view_as: null,
  isDemo: true,
  expires_at: new Date(Date.now() + 3600_000),
  ...over,
});

describe("view-as session logic", () => {
  it("demo manager, no view_as: normal manager session", () => {
    const view = sessionView(row({}), true);
    expect(view.personId).toBe("manager-person");
    expect(view.isManager).toBe(true);
  });

  it("demo manager viewing as Chong: viewed person, not a manager", () => {
    const view = sessionView(row({ view_as: "chong" }), true);
    expect(view.personId).toBe("chong");
    expect(view.isManager).toBe(false);
  });

  it("non-demo house ignores view_as: manager stays manager", () => {
    const view = sessionView(row({ view_as: "chong" }), false);
    expect(view.personId).toBe("manager-person");
    expect(view.isManager).toBe(true);
  });

  it("non-manager sessions never swap: the viewed person stays null-safe", () => {
    // A member session with a stray view_as (should not exist, but be safe).
    const view = sessionView(
      row({ person_id: "member", is_manager: false, view_as: "someone" }),
      true
    );
    expect(view.personId).toBe("member");
    expect(view.isManager).toBe(false);
  });

  it("manager endpoints return 403 while viewing as: policy layer", async () => {
    // The routes gate on session.isManager; the viewed session is not a
    // manager, so billsListPolicy/billDetailPolicy refuse.
    const { billsListPolicy, billDetailPolicy } = await import("../../src/server/policy");
    const viewing = sessionView(row({ view_as: "chong" }), true);
    expect(viewing.isManager).toBe(false);
    expect(billDetailPolicy(viewing)).toBe(false);
    const list = billsListPolicy(viewing);
    // Chong has a name (personId set), so list is allowed but memberless.
    expect(list.allowed).toBe(true);
    if (list.allowed) expect(list.includeMembers).toBe(false);
  });
});
