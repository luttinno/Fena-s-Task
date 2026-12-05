import { Button } from "./Button";

export function Pagination({
  page,
  hasMore,
  onChange,
}: {
  page: number;
  hasMore: boolean;
  onChange: (page: number) => void;
}) {
  return (
    <div className="pagination">
      <span>Page {page}</span>
      <div>
        <Button
          size="small"
          disabled={page === 1}
          onClick={() => onChange(page - 1)}
        >
          Previous
        </Button>{" "}
        <Button
          size="small"
          disabled={!hasMore}
          onClick={() => onChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
