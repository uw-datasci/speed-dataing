import assert from "node:assert/strict";
import { test } from "node:test";
import type { Queryable } from "../src/lib/db";
import {
  applyRoundAction,
  FORWARD_TRANSITIONS,
  isRoundAction,
  type RoundAction,
} from "../src/lib/round";

/**
 * A scripted transaction: answers each statement by pattern and records the SQL,
 * so tests can check which writes an action makes without a real database.
 */
function fakeTx(
  state: string,
  opts: { currMatches?: number; archived?: number; deleted?: number } = {}
) {
  const statements: string[] = [];
  const tx: Queryable = {
    async query<T>(text: string): Promise<T[]> {
      const sql = text.replace(/\s+/g, " ").trim();
      statements.push(sql);
      if (sql.startsWith("SELECT value FROM settings")) return [{ value: state }] as T[];
      if (sql.startsWith("SELECT count(*)::int AS n FROM curr_matches")) {
        return [{ n: opts.currMatches ?? 0 }] as T[];
      }
      if (sql.startsWith("INSERT INTO previous_matches")) {
        return Array.from({ length: opts.archived ?? 0 }, (_, i) => ({ id: `pm-${i}` })) as T[];
      }
      if (sql.startsWith("WITH gone AS")) return [{ n: opts.deleted ?? 0 }] as T[];
      if (sql.startsWith("INSERT INTO settings")) {
        return [
          {
            id: 1,
            key: "session_state",
            value: "__set__",
            created_at: new Date(),
            updated_at: new Date(),
          },
        ] as T[];
      }
      return [] as T[];
    },
  };
  const wrote = (prefix: string) => statements.some((s) => s.startsWith(prefix));
  return { tx, statements, wrote };
}

test("only known actions are accepted", () => {
  for (const action of ["start_form", "start_matching", "release_matches", "reset", "wipe"]) {
    assert.ok(isRoundAction(action), action);
  }
  for (const bad of ["", "delete", "RESET", undefined, 1]) assert.ok(!isRoundAction(bad));
});

test("forward steps only run from their own state and refuse everything else with 409", async () => {
  const states = ["idle", "form_active", "matching_in_progress", "matches_released"];
  for (const [action, { from, to }] of Object.entries(FORWARD_TRANSITIONS)) {
    for (const state of states) {
      const { tx, wrote } = fakeTx(state, { currMatches: 3 });
      const result = await applyRoundAction(tx, action as RoundAction);
      if (state === from) {
        assert.ok(result.ok, `${action} from ${state}`);
        assert.equal(result.newState, to);
        assert.ok(wrote("INSERT INTO settings"));
      } else {
        assert.ok(!result.ok, `${action} from ${state} must be refused`);
        assert.equal(result.status, 409);
        assert.equal(result.body.currentState, state);
        assert.ok(!wrote("INSERT INTO settings"), "state is unchanged when refused");
      }
    }
  }
});

test("release needs matches, and archives them to previous_matches only on release", async () => {
  const empty = fakeTx("matching_in_progress", { currMatches: 0 });
  const refused = await applyRoundAction(empty.tx, "release_matches");
  assert.ok(!refused.ok && refused.status === 409);
  assert.ok(!empty.wrote("INSERT INTO previous_matches"));

  const ready = fakeTx("matching_in_progress", { currMatches: 4, archived: 4 });
  const released = await applyRoundAction(ready.tx, "release_matches");
  assert.ok(released.ok);
  assert.equal(released.summary.archivedMatches, 4);
  const archive = ready.statements.find((s) => s.startsWith("INSERT INTO previous_matches"))!;
  assert.match(archive, /user_id IS NOT NULL/, "placeholder pairs are never archived");
  assert.match(archive, /ON CONFLICT DO NOTHING/);
});

test("reset after release needs confirmation, then keeps only opt-ins and clears the round", async () => {
  const unconfirmed = fakeTx("matches_released");
  const refused = await applyRoundAction(unconfirmed.tx, "reset");
  assert.ok(
    !refused.ok && refused.status === 409 && refused.body.requiresConfirmation === true
  );
  assert.ok(!unconfirmed.wrote("DELETE"), "nothing is deleted without confirmation");

  const { tx, statements, wrote } = fakeTx("matches_released", { deleted: 5 });
  const result = await applyRoundAction(tx, "reset", { confirmDelete: true });
  assert.ok(result.ok);
  assert.equal(result.newState, "idle");
  assert.equal(result.summary.deletedResponses, 5);
  assert.ok(
    statements.some((s) => /DELETE FROM form_responses WHERE NOT stay_in_database/.test(s))
  );
  assert.ok(wrote("UPDATE form_responses SET stay_in_database = false"));
  assert.ok(wrote("DELETE FROM curr_matches"), "stale matches are cleared");
  assert.ok(wrote("DELETE FROM manual_match_pairs"));
  assert.ok(wrote("DELETE FROM form_responses WHERE is_placeholder"));
  assert.ok(!wrote("DELETE FROM previous_matches"), "history is kept");
});

test("cancelling an unreleased round keeps responses but clears matches and pairs", async () => {
  for (const state of ["idle", "form_active", "matching_in_progress"]) {
    const { tx, statements, wrote } = fakeTx(state);
    const result = await applyRoundAction(tx, "reset");
    assert.ok(result.ok, state);
    assert.equal(result.newState, "idle");
    assert.ok(wrote("DELETE FROM curr_matches"));
    assert.ok(!statements.some((s) => /NOT stay_in_database/.test(s)), "responses are kept");
  }
});

test("wipe needs the typed confirmation, deletes every response, and keeps history", async () => {
  const unconfirmed = fakeTx("form_active");
  const refused = await applyRoundAction(unconfirmed.tx, "wipe", { confirmText: "wipe" });
  assert.ok(!refused.ok && refused.status === 400);
  assert.ok(!unconfirmed.wrote("DELETE"));

  const { tx, wrote } = fakeTx("matches_released", { deleted: 12 });
  const result = await applyRoundAction(tx, "wipe", { confirmText: "WIPE" });
  assert.ok(result.ok);
  assert.equal(result.newState, "idle");
  assert.equal(result.summary.deletedResponses, 12);
  assert.ok(wrote("DELETE FROM curr_matches"));
  assert.ok(!wrote("DELETE FROM previous_matches"));
});
