// Run after the disposable local receiver integration fixture. It leaves one
// synthetic sent report and disables the adapter before the browser checks.
import config from "./playwright.catalog";
export default {...config,testDir:"tests/research"};
