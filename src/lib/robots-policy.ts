// Review deployment (synthetic data only): no robots directives at all, so Google-Extended/Gemini and other AI or testing
// fetchers read every page without ambiguity. Everywhere else pages stay noindex until the landing page is published.
export const reviewOpenToAI = () => process.env.REVIEW_DEPLOYMENT === "on";
export const hiddenRobots = () => (reviewOpenToAI() ? undefined : { index: false, follow: false });
