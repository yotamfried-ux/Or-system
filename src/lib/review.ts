/** Review deployment (synthetic data only): REVIEW_DEPLOYMENT=on on the review project, or any non-production run. */
export const reviewDeployment = () => process.env.REVIEW_DEPLOYMENT === "on";
/** Demo tooling (demo bar, ?as= links, screen map, llms.txt, screenshots) is shown only on a review deployment or locally. */
export const reviewTools = () => reviewDeployment() || process.env.NODE_ENV === "development";
/** The demo site: Cloud Run itself names the running service. People who also have a real account mistook it for the live site. */
export const demoSite = () => process.env.K_SERVICE === "or-review-staging";
export const LIVE_SITE = "https://app.orzandbank.com";
