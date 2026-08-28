import assert from "node:assert/strict";
import test from "node:test";
import { AccountAccessError, WorkspaceRegistry } from "../src/learning_workspace_service.js";

test("suspending a school account blocks new learner chat sessions", () => {
  const registry = new WorkspaceRegistry();
  registry.add({ id: "academy-42", name: "Northfield Academy", channel: "tenant-academy-42-classroom", status: "active" });

  assert.equal(registry.requireActive("academy-42").status, "active");
  registry.suspend("academy-42");
  assert.throws(() => registry.requireActive("academy-42"), (error) => {
    assert.ok(error instanceof AccountAccessError);
    assert.equal(error.status, 403);
    return true;
  });
});
