import { test } from "node:test";
import assert from "node:assert/strict";
import { navigation } from "../src/lib/data";
import { TEMPORARILY_HIDDEN_PATHS, isTemporarilyHidden } from "../src/lib/hidden-modules";
import { canAccessPath, roleHome, APP_ROLES } from "../src/lib/rbac";

test("temporary hidden pages do not appear in menus or allow direct navigation", () => {
  for (const path of TEMPORARILY_HIDDEN_PATHS) {
    assert.equal(navigation.some(item => item.href === path), false);
    for (const role of APP_ROLES) assert.equal(canAccessPath(role, path), false);
    assert.equal(isTemporarilyHidden(`${path}/detail`), true);
  }
  for (const role of APP_ROLES) assert.equal(canAccessPath(role, roleHome(role)), true);
  assert.equal(canAccessPath("ADMIN_UTAMA", "/invoices"), true);
  assert.equal(canAccessPath("STAFF_REPORTING", "/weekly-report"), true);
});
