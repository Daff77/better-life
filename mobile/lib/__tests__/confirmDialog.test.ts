import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  confirmDestructive,
  dismissDialog,
  getCurrentDialog,
  resetDialogQueue,
  showAlert,
  showConfirm,
  subscribeDialog,
} from "../confirm";

describe("lib/confirm dialog queue", () => {
  beforeEach(() => {
    resetDialogQueue();
  });

  it("enqueues a destructive confirmation with trash icon and danger tone", () => {
    let confirmed = false;
    const id = confirmDestructive(
      "Delete post?",
      "This post will be removed.",
      "Delete",
      () => {
        confirmed = true;
      }
    );

    const active = getCurrentDialog();
    assert.ok(active);
    assert.equal(active.id, id);
    assert.equal(active.tone, "danger");
    assert.equal(active.icon, "trash");
    assert.equal(active.buttons.length, 2);
    assert.equal(active.buttons[0].style, "cancel");
    assert.equal(active.buttons[1].style, "destructive");
    assert.equal(active.buttons[1].label, "Delete");

    active.buttons[1].onPress?.();
    assert.equal(confirmed, true);
  });

  it("supports custom tones and icons for showConfirm and showAlert", () => {
    showConfirm({
      title: "Premium recipe",
      message: "Upgrade to view.",
      cancelLabel: "Later",
      confirmLabel: "View Plans",
      tone: "premium",
      icon: "crown",
      onConfirm: () => {},
    });

    const first = getCurrentDialog();
    assert.ok(first);
    assert.equal(first.tone, "premium");
    assert.equal(first.icon, "crown");
    assert.equal(first.buttons[0].label, "Later");
    assert.equal(first.buttons[1].style, "primary");

    showAlert("Saved", "Recipe updated.", { tone: "success", icon: "checkCircle" });

    // FIFO queue keeps the first dialog active until dismissed.
    assert.equal(getCurrentDialog()?.id, first.id);

    dismissDialog(first.id);
    const second = getCurrentDialog();
    assert.ok(second);
    assert.equal(second.tone, "success");
    assert.equal(second.icon, "checkCircle");
    assert.equal(second.buttons.length, 1);
  });

  it("notifies subscribers on enqueue and dismiss", () => {
    let notifications = 0;
    const unsubscribe = subscribeDialog(() => {
      notifications += 1;
    });

    const id = showAlert("Heads up", "Check connection.");
    dismissDialog(id);
    unsubscribe();
    showAlert("After unsubscribe", "Should not notify.");

    assert.equal(notifications, 2);
    assert.equal(getCurrentDialog()?.title, "After unsubscribe");
  });

  it("ignores dismissing an unknown dialog id", () => {
    const id = showAlert("Info", "Still here.");
    const removed = dismissDialog(id + 999);
    assert.equal(removed, null);
    assert.equal(getCurrentDialog()?.id, id);
  });
});
