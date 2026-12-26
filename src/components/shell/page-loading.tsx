/** What stands in a page's place from the press until the page is here. It appears only when the wait can be felt. */
export function PageLoading() {
  return (
    <div className="page-loading stack" role="status">
      <span className="sr-only">טוענים…</span>
      <div className="skeleton page-loading__title" />
      <div className="skeleton page-loading__line" />
      <div className="skeleton page-loading__panel" />
      <div className="skeleton page-loading__panel" />
    </div>
  );
}
