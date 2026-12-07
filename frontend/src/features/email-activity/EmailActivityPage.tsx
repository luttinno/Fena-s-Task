import { useEffect, useState } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { LoadingState } from "../../components/ui/LoadingState";
import { Pagination, PageSizeSelector } from "../../components/ui/Pagination";
import { formatDate, getErrorMessage } from "../../utils/format";
import {
  getWorkerStatus,
  listEmailActivity,
  type EmailActivity,
  type EmailJob,
  type WorkerStatus,
} from "./email-activity.api";

const workerLabels: Record<WorkerStatus["status"], string> = {
  running: "Running",
  inactive: "Not currently running",
  unknown: "Unknown",
};

const statusLabels: Record<EmailJob["status"], string> = {
  pending: "Pending",
  processing: "Processing",
  sent: "Sent",
  failed: "Failed",
};

function sameActivity(
  previous: EmailActivity | null,
  next: EmailActivity,
): boolean {
  return (
    previous !== null &&
    previous.page === next.page &&
    previous.hasMore === next.hasMore &&
    previous.summary.total === next.summary.total &&
    previous.summary.sent === next.summary.sent &&
    previous.summary.pending === next.summary.pending &&
    previous.summary.failed === next.summary.failed &&
    previous.items.length === next.items.length &&
    previous.items.every((item, index) => {
      const other = next.items[index];
      return (
        item.id === other.id &&
        item.orderId === other.orderId &&
        item.recipientEmail === other.recipientEmail &&
        item.status === other.status &&
        item.attempts === other.attempts &&
        item.createdAt === other.createdAt &&
        item.processedAt === other.processedAt &&
        item.lastError === other.lastError
      );
    })
  );
}

export function EmailActivityPage() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [activity, setActivity] = useState<EmailActivity | null>(null);
  const [worker, setWorker] = useState<WorkerStatus>({
    status: "unknown",
    lastSeenAt: null,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (search !== debouncedSearch) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setLoading(true);
    setActivity(null);
    setError("");

    async function refresh() {
      const [jobs, status] = await Promise.allSettled([
        listEmailActivity(
          page,
          pageSize,
          debouncedSearch,
          statusFilter,
          controller.signal,
        ),
        getWorkerStatus(controller.signal),
      ]);
      if (controller.signal.aborted) return;
      if (jobs.status === "fulfilled") {
        const lastPage = Math.max(
          1,
          Math.ceil(jobs.value.summary.total / pageSize),
        );
        if (page > lastPage) {
          setSelectedId(null);
          setPage(lastPage);
        } else {
          setActivity((previous) =>
            sameActivity(previous, jobs.value) ? previous : jobs.value,
          );
        }
        setError("");
      } else {
        setError(getErrorMessage(jobs.reason));
      }
      const nextWorker: WorkerStatus =
        status.status === "fulfilled"
          ? status.value
          : { status: "unknown", lastSeenAt: null };
      setWorker((previous) =>
        previous.status === nextWorker.status &&
        previous.lastSeenAt === nextWorker.lastSeenAt
          ? previous
          : nextWorker,
      );
      setLoading(false);
      timer = setTimeout(refresh, 8_000);
    }

    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [page, pageSize, revision, search, debouncedSearch, statusFilter]);

  const selected = activity?.items.find((item) => item.id === selectedId);

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1>Email Activity</h1>
          <p className="subtitle">
            Review confirmation email jobs and worker status.
          </p>
        </div>
      </div>
      <p className="subtitle">
        Email delivery is simulated. No actual emails are sent. Successful
        payments enqueue confirmation email jobs, which are processed
        asynchronously by the background worker.
      </p>
      <section className="panel mt-6" aria-label="Email activity summary">
        <div className="panel-heading">
          <div>
            <h2>Summary</h2>
            <p>
              Worker: <strong>{workerLabels[worker.status]}</strong>
              {worker.lastSeenAt &&
                ` · Last heartbeat ${formatDate(worker.lastSeenAt)}`}
            </p>
          </div>
        </div>
        {activity && (
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
            <div>
              Total <strong>{activity.summary.total}</strong>
            </div>
            <div>
              Processed <strong>{activity.summary.sent}</strong>
            </div>
            <div>
              Pending / retrying <strong>{activity.summary.pending}</strong>
            </div>
            <div>
              Failed <strong>{activity.summary.failed}</strong>
            </div>
          </div>
        )}
      </section>
      <section className="panel mt-6" aria-label="Email jobs">
        <div className="panel-heading">
          <div>
            <h2>Email jobs</h2>
            <p>Newest jobs first.</p>
          </div>
        </div>
        <div className="filters">
          <label className="search-field">
            <span className="sr-only">Search email jobs by recipient</span>
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              placeholder="Search recipients"
              maxLength={128}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
                setSelectedId(null);
                setLoading(true);
                setActivity(null);
                setError("");
              }}
            />
          </label>
          <label>
            <span className="sr-only">Filter by email status</span>
            <select
              className="filter-select email-status-select cursor-pointer font-medium"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setSelectedId(null);
                setPage(1);
              }}
            >
              <option className="bg-white text-slate-700" value="">
                All statuses
              </option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option
                  className="bg-white text-slate-700"
                  value={value}
                  key={value}
                >
                  {label}
                </option>
              ))}
            </select>
          </label>
          <PageSizeSelector
            label="Email jobs per page"
            value={pageSize}
            onChange={(size) => {
              setSelectedId(null);
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
        {error && (
          <div className="panel-message">
            <Alert message={error} />
            <Button onClick={() => setRevision((value) => value + 1)}>
              Try again
            </Button>
          </div>
        )}
        {loading && (
          <EmptyState>
            <LoadingState label="Loading email activity" />
          </EmptyState>
        )}
        {activity &&
          (activity.items.length === 0 ? (
            <EmptyState>
              <strong>No email jobs found</strong>
              <p>
                {debouncedSearch.trim() || statusFilter
                  ? "Try a different search or status."
                  : "Successful payments create confirmation jobs."}
              </p>
            </EmptyState>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>RECIPIENT</th>
                    <th>ORDER</th>
                    <th>STATUS</th>
                    <th>ATTEMPTS</th>
                    <th>CREATED</th>
                    <th>
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activity.items.map((job) => (
                    <tr key={job.id}>
                      <td>{job.recipientEmail}</td>
                      <td>{job.orderId}</td>
                      <td>{job.status}</td>
                      <td>{job.attempts}</td>
                      <td>{formatDate(job.createdAt)}</td>
                      <td>
                        <button
                          className="text-link"
                          onClick={() => setSelectedId(job.id)}
                          aria-label={`View email job ${job.id}`}
                        >
                          View →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        {activity && (
          <Pagination
            page={page}
            hasMore={activity.hasMore}
            totalPages={Math.ceil(activity.summary.total / pageSize)}
            pageLimit={10_000}
            range={{ pageSize, totalItems: activity.summary.total }}
            onChange={(next) => {
              setSelectedId(null);
              setPage(next);
            }}
          />
        )}
      </section>
      {selected && (
        <section className="panel mt-6" aria-label="Email job details">
          <div className="panel-heading">
            <div>
              <h2>Job details</h2>
              <p>{selected.id}</p>
            </div>
            <Button size="small" onClick={() => setSelectedId(null)}>
              Close
            </Button>
          </div>
          <div className="p-5">
            <p>
              <strong>Recipient:</strong> {selected.recipientEmail}
            </p>
            <p>
              <strong>Order:</strong> {selected.orderId}
            </p>
            <p>
              <strong>Status:</strong> {selected.status}
            </p>
            <p>
              <strong>Attempts:</strong> {selected.attempts}
            </p>
            <p>
              <strong>Created:</strong> {formatDate(selected.createdAt)}
            </p>
            <p>
              <strong>Processed:</strong>{" "}
              {selected.processedAt
                ? formatDate(selected.processedAt)
                : "Not yet"}
            </p>
            {selected.lastError && (
              <p>
                <strong>Last error:</strong> {selected.lastError}
              </p>
            )}
          </div>
        </section>
      )}
    </>
  );
}
