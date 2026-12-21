// This suite activates synthetic collection notices in a disposable DB.
// Use its own database. The versions remain immutable even after a test.
import config from "./playwright.catalog";
export default {...config,testDir:"tests/collection"};
