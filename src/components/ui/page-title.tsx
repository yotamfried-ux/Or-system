import { BackArrow } from "./back-arrow";

/** The title of a page behind another page, with the way back beside it. `parent` is where it leads when no page was open before. */
export function PageTitle({ parent, children }: { parent: string; children: React.ReactNode }) {
  return <div className="page-title"><BackArrow parent={parent} /><h1>{children}</h1></div>;
}
