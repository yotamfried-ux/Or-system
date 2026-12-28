/** Address of a demonstration. Browsers keep the files for a week, so raise the number whenever a picture changes. */
export const demoFile = (slug: string, ext: "gif" | "png") => `/exercises/${slug}.${ext}?v=3`;
