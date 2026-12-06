import { useId } from "react";
import { Button } from "./Button";

export function PageSizeSelector({
  value,
  label,
  onChange,
}: {
  value: number;
  label: string;
  onChange: (pageSize: number) => void;
}) {
  return (
    <label className="pagination-page-size">
      <select
        aria-label={label}
        className="filter-select cursor-pointer font-medium"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {[5, 10, 20].map((size) => (
          <option className="bg-white text-slate-700" value={size} key={size}>
            {size}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Pagination({
  page,
  hasMore,
  totalPages,
  pageLimit,
  range,
  onChange,
}: {
  page: number;
  hasMore: boolean;
  totalPages?: number;
  pageLimit?: number;
  range?: { pageSize: number; totalItems: number };
  onChange: (page: number) => void;
}) {
  const jumpId = useId();
  const lastAccessiblePage =
    totalPages === undefined
      ? undefined
      : Math.min(totalPages, pageLimit ?? totalPages);
  const pages =
    lastAccessiblePage === undefined || lastAccessiblePage === 0
      ? []
      : Array.from(
          new Set([
            1,
            ...Array.from({ length: 5 }, (_, index) => page - 2 + index).filter(
              (value) => value > 1 && value < lastAccessiblePage,
            ),
            lastAccessiblePage,
          ]),
        ).sort((a, b) => a - b);

  return (
    <div
      className={`pagination${totalPages === undefined ? "" : " pagination--numbered"}`}
      role="navigation"
      aria-label="Pagination"
    >
      <span>
        {totalPages === 0
          ? "No pages"
          : `Page ${page}${totalPages === undefined ? "" : ` of ${totalPages}`}`}
        {range &&
          (range.totalItems === 0
            ? " · Showing 0 of 0"
            : ` · Showing ${(page - 1) * range.pageSize + 1}–${Math.min(page * range.pageSize, range.totalItems)} of ${range.totalItems}`)}
      </span>
      {totalPages !== undefined &&
        lastAccessiblePage !== undefined &&
        lastAccessiblePage < totalPages && (
          <span>
            Navigation is limited to the first {lastAccessiblePage} pages.
          </span>
        )}
      <div className={totalPages === undefined ? "" : "pagination-controls"}>
        <Button
          size="small"
          disabled={page === 1}
          onClick={() => onChange(page - 1)}
        >
          Previous
        </Button>{" "}
        {pages.map((value, index) => (
          <span key={value} className="pagination-page">
            {index > 0 && value - pages[index - 1] > 1 && (
              <span aria-hidden="true">…</span>
            )}
            <Button
              size="small"
              className={value === page ? "button--selected" : ""}
              aria-label={`Page ${value}`}
              aria-current={value === page ? "page" : undefined}
              onClick={() => onChange(value)}
            >
              {value}
            </Button>
          </span>
        ))}
        <Button
          size="small"
          disabled={
            !hasMore ||
            (lastAccessiblePage !== undefined && page >= lastAccessiblePage)
          }
          onClick={() => onChange(page + 1)}
        >
          Next
        </Button>
      </div>
      {lastAccessiblePage !== undefined && lastAccessiblePage > 1 && (
        <form
          className="pagination-jump"
          onSubmit={(event) => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get("page");
            const target = Number(value);
            if (
              Number.isInteger(target) &&
              target >= 1 &&
              target <= lastAccessiblePage
            ) {
              onChange(target);
              event.currentTarget.reset();
            }
          }}
        >
          <label htmlFor={jumpId}>Go to page</label>
          <input
            id={jumpId}
            name="page"
            type="number"
            min={1}
            max={lastAccessiblePage}
            required
          />
          <Button size="small" type="submit">
            Go
          </Button>
        </form>
      )}
    </div>
  );
}
