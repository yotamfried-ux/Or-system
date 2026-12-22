// Run only on a dedicated disposable database. Publishing even a synthetic
// plan switches catalog behavior for all other accounts in the same database.
import config from "./playwright.config";
export default {...config,testDir:"tests/isolated",workers:1,reporter:"list" as const,
  use:{...config.use,launchOptions:process.env.TEST_CHROMIUM?{executablePath:process.env.TEST_CHROMIUM}:{}},
};
