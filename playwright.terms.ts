// Dedicated disposable cluster. Each test publishes a new synthetic terms version.
import config from "./playwright.catalog";
export default {...config,testDir:"tests/terms"};
