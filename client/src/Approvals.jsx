import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock3,
  Wallet,
  Building2,
  UserRound,
  Tag,
  Link2,
  FileText,
  ShieldCheck,
  AlertCircle,
  ArrowUpRight,
  Inbox,
  CalendarDays,
} from "lucide-react";

import { apiRequest } from "./api";
import "./Approvals.css";

/* -------------------- Constants -------------------- */

const STATUSES = ["All", "Pending", "Approved", "Paid", "Rejected"];

const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "highest", label: "Highest amount" },
  { value: "lowest", label: "Lowest amount" },
];

const MIN_REASON = 3;
const MAX_REASON = 500;

/* -------------------- Helpers -------------------- */

function formatMoney(value) {
  const amount = Number(value ?? 0);

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

function getId(item) {
  return String(item?.id ?? item?._id ?? item?.expense_id ?? "");
}

function normalizeStatus(status) {
  const value = String(status || "Pending").trim().toLowerCase();
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function statusClass(status) {
  return normalizeStatus(status).toLowerCase().replace(/\s+/g, "-");
}

function formatDate(value) {
  if (!value) return "Not available";

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

function getTimestamp(value) {
  if (!value) return 0;

  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function getErrorMessage(error) {
  const detail =
    error?.response?.data?.detail ??
    error?.response?.data?.message ??
    error?.detail ??
    error?.message;

  if (Array.isArray(detail)) {
    return detail
      .map((item) => item.msg || item.message || "")
      .filter(Boolean)
      .join(", ");
  }

  if (typeof detail === "string" && detail.trim()) return detail;

  return "Something went wrong. Please try again.";
}

function getReview(expense) {
  const approval = expense?.approval || {};

  return {
    reviewer:
      approval.reviewed_by_name ||
      approval.reviewer_name ||
      approval.reviewed_by ||
      "",
    reviewedAt: approval.reviewed_at || "",
    reason: approval.rejection_reason || approval.reason || "",
  };
}

function getExpensesArray(response) {
  const options = [
    response,
    response?.expenses,
    response?.approvals,
    response?.data?.expenses,
    response?.data?.approvals,
    response?.data,
    response?.results,
  ];

  return options.find(Array.isArray) ?? [];
}

function getUpdatedExpense(response) {
  if (!response || typeof response !== "object") return null;

  const candidate = response.expense || response.data?.expense || response.data;

  if (!candidate || typeof candidate !== "object") return null;

  // Ignore response metadata such as { success: true, message: "Approved" }.
  if (!getId(candidate) && !candidate.status && !candidate.approval) {
    return null;
  }

  return candidate;
}

/* -------------------- Small components -------------------- */

function StatCard({ icon: Icon, label, value, detail, tone }) {
  return (
    <article className={`approvals-stat ${tone}`}>
      <span className="approvals-stat-icon" aria-hidden="true">
        <Icon size={17} />
      </span>

      <div>
        <span className="approvals-stat-label">{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </article>
  );
}

function InfoField({ label, value, muted = false }) {
  return (
    <div className="approvals-info-field">
      <span>{label}</span>
      <strong className={muted ? "is-muted" : ""}>{value}</strong>
    </div>
  );
}

function TimelineStep({ state, title, text }) {
  return (
    <li className={`approvals-step ${state}`}>
      <span className="approvals-step-dot" aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <span>{text}</span>
      </div>
    </li>
  );
}

/* -------------------- Approvals component -------------------- */

export default function Approvals({ user }) {
  const role = String(
    user?.activeRole ?? user?.role ?? user?.user_role ?? user?.user?.role ?? ""
  )
    .trim()
    .toLowerCase();

  const isAdmin = ["admin", "administrator"].includes(role);

  const [expenses, setExpenses] = useState([]);
  const [selectedId, setSelectedId] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy, setSortBy] = useState("newest");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Decision dialog: { type: "approve" | "reject", expense }
  const [decision, setDecision] = useState(null);
  const [reason, setReason] = useState("");
  const [decisionError, setDecisionError] = useState("");

  /* -------------------- Load approvals -------------------- */

  const loadApprovals = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const response = await apiRequest("/budgets/approvals", {
        method: "GET",
        timeoutMs: 45000,
      });

      const validExpenses = getExpensesArray(response)
        .filter((expense) => getId(expense))
        .map((expense) => ({
          ...expense,
          status: normalizeStatus(expense.status),
        }));

      setExpenses(validExpenses);

      setSelectedId((currentId) => {
        if (currentId && validExpenses.some((item) => getId(item) === currentId)) {
          return currentId;
        }

        const firstPending = validExpenses.find(
          (item) => item.status === "Pending"
        );

        return getId(firstPending || validExpenses[0]);
      });
    } catch (err) {
      // Keep previously loaded records so a failed refresh does not show zeros.
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) {
      loadApprovals();
    } else {
      setLoading(false);
    }
  }, [isAdmin, loadApprovals]);

  /* -------------------- Summary -------------------- */

  const counts = useMemo(() => {
    const countBy = (status) =>
      expenses.filter((item) => normalizeStatus(item.status) === status).length;

    return {
      All: expenses.length,
      Pending: countBy("Pending"),
      Approved: countBy("Approved"),
      Paid: countBy("Paid"),
      Rejected: countBy("Rejected"),
    };
  }, [expenses]);

  const pendingAmount = useMemo(
    () =>
      expenses
        .filter((item) => normalizeStatus(item.status) === "Pending")
        .reduce((total, item) => total + (Number(item.amount) || 0), 0),
    [expenses]
  );

  /* -------------------- Search, filter and sort -------------------- */

  const filteredExpenses = useMemo(() => {
    const query = search.trim().toLowerCase();

    const list = expenses.filter((expense) => {
      const matchesStatus =
        statusFilter === "All" || normalizeStatus(expense.status) === statusFilter;

      if (!matchesStatus) return false;
      if (!query) return true;

      return [
        expense.description,
        expense.category,
        expense.event_name,
        expense.event_id,
        expense.requested_by_name,
        expense.requested_by,
        expense.linked_item_name,
        expense.linked_item_type,
        getId(expense),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });

    const dateOf = (item) => getTimestamp(item.created_at || item.expense_date);
    const amountOf = (item) => Number(item.amount) || 0;

    return list.sort((a, b) => {
      if (sortBy === "oldest") return dateOf(a) - dateOf(b);
      if (sortBy === "highest") return amountOf(b) - amountOf(a);
      if (sortBy === "lowest") return amountOf(a) - amountOf(b);
      return dateOf(b) - dateOf(a);
    });
  }, [expenses, search, statusFilter, sortBy]);

  /* -------------------- Selected expense -------------------- */

  const selectedExpense = useMemo(
    () =>
      filteredExpenses.find((item) => getId(item) === selectedId) ||
      filteredExpenses[0] ||
      null,
    [filteredExpenses, selectedId]
  );

  useEffect(() => {
    const nextId = getId(selectedExpense);

    if (nextId && nextId !== selectedId) setSelectedId(nextId);
  }, [selectedExpense, selectedId]);

  const updateExpense = useCallback((id, updatedExpense, fallback = {}) => {
    setExpenses((current) =>
      current.map((item) =>
        getId(item) !== id
          ? item
          : { ...item, ...fallback, ...(updatedExpense || {}), id: getId(item) }
      )
    );
  }, []);

  /* -------------------- Decision dialog -------------------- */

  function openDecision(type, expense) {
    if (processingId || normalizeStatus(expense.status) !== "Pending") return;

    setDecision({ type, expense });
    setReason("");
    setDecisionError("");
  }

  const closeDecision = useCallback(() => {
    if (processingId) return;

    setDecision(null);
    setReason("");
    setDecisionError("");
  }, [processingId]);

  useEffect(() => {
    if (!decision) return undefined;

    function onKeyDown(event) {
      if (event.key === "Escape") closeDecision();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [decision, closeDecision]);

  async function confirmDecision(event) {
    event.preventDefault();

    if (!decision || processingId) return;

    const { type, expense } = decision;
    const id = getId(expense);
    const cleanReason = reason.trim();

    if (type === "reject") {
      if (cleanReason.length < MIN_REASON) {
        setDecisionError(
          `Please enter a rejection reason of at least ${MIN_REASON} characters.`
        );
        return;
      }

      if (cleanReason.length > MAX_REASON) {
        setDecisionError(
          `The rejection reason cannot exceed ${MAX_REASON} characters.`
        );
        return;
      }
    }

    setProcessingId(id);
    setDecisionError("");
    setError("");
    setSuccess("");

    try {
      if (type === "approve") {
        const response = await apiRequest(
          `/budgets/expenses/${encodeURIComponent(id)}/approve`,
          { method: "POST", timeoutMs: 45000 }
        );

        updateExpense(id, getUpdatedExpense(response), { status: "Approved" });

        setSuccess(
          response?.message ||
            response?.data?.message ||
            "Expense approved successfully."
        );
      } else {
        const response = await apiRequest(
          `/budgets/expenses/${encodeURIComponent(id)}/reject`,
          {
            method: "POST",
            body: JSON.stringify({ reason: cleanReason }),
            timeoutMs: 45000,
          }
        );

        const updated = getUpdatedExpense(response);

        updateExpense(
          id,
          updated
            ? {
                ...updated,
                approval: {
                  ...(expense.approval || {}),
                  ...(updated.approval || {}),
                  rejection_reason:
                    updated.approval?.rejection_reason || cleanReason,
                },
              }
            : null,
          {
            status: "Rejected",
            approval: {
              ...(expense.approval || {}),
              rejection_reason: cleanReason,
            },
          }
        );

        setSuccess(
          response?.message ||
            response?.data?.message ||
            "Expense rejected successfully."
        );
      }

      setDecision(null);
      setReason("");
    } catch (err) {
      setDecisionError(getErrorMessage(err));
    } finally {
      setProcessingId("");
    }
  }

  /* -------------------- Access control -------------------- */

  if (!isAdmin) {
    return (
      <section className="approvals-page">
        <div className="approvals-access">
          <ShieldCheck size={34} />
          <h2>Administrator access required</h2>
          <p>Only administrators can review and decide expense requests.</p>
        </div>
      </section>
    );
  }

  const selectedStatus = selectedExpense
    ? normalizeStatus(selectedExpense.status)
    : "";

  const review = selectedExpense ? getReview(selectedExpense) : {};
  const filtersActive = Boolean(search) || statusFilter !== "All";

  function clearFilters() {
    setSearch("");
    setStatusFilter("All");
  }

  /* -------------------- Render -------------------- */

  return (
    <section className="approvals-page">
      <header className="approvals-page-header">
        <div>
          <p className="approvals-eyebrow">FINANCE</p>
          <h2>Expense Approvals</h2>
          <p>Review, verify and manage expense requests across your events.</p>
        </div>

        <button
          type="button"
          className="approvals-secondary-button"
          onClick={() => loadApprovals(true)}
          disabled={loading || refreshing}
        >
          <RefreshCw
            size={14}
            className={refreshing ? "approvals-rotating" : ""}
          />
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </header>

      {error && (
        <div className="approvals-alert approvals-alert-error" role="alert">
          <AlertCircle size={15} />
          <span>{error}</span>
          <button type="button" aria-label="Dismiss error" onClick={() => setError("")}>
            ×
          </button>
        </div>
      )}

      {success && (
        <div className="approvals-alert approvals-alert-success" role="status">
          <CheckCircle2 size={15} />
          <span>{success}</span>
          <button
            type="button"
            aria-label="Dismiss success message"
            onClick={() => setSuccess("")}
          >
            ×
          </button>
        </div>
      )}

      {/* -------------------- Stats -------------------- */}

      <section className="approvals-stats" aria-label="Approval summary">
        <StatCard
          icon={Clock3}
          tone="pending"
          label="Awaiting review"
          value={counts.Pending}
          detail="Pending requests"
        />
        <StatCard
          icon={CheckCircle2}
          tone="approved"
          label="Approved"
          value={counts.Approved}
          detail="Cleared for payment"
        />
        <StatCard
          icon={Wallet}
          tone="paid"
          label="Paid"
          value={counts.Paid}
          detail="Completed payments"
        />
        <StatCard
          icon={XCircle}
          tone="rejected"
          label="Rejected"
          value={counts.Rejected}
          detail="Declined requests"
        />

        <article className="approvals-stat approvals-stat-value">
          <div>
            <span className="approvals-stat-label">Pending value</span>
            <strong>{formatMoney(pendingAmount)}</strong>
            <small>Amount awaiting decision</small>
          </div>
        </article>
      </section>

      {/* -------------------- Toolbar -------------------- */}

      <section className="approvals-toolbar">
        <div className="approvals-tabs" role="tablist" aria-label="Filter by status">
          {STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={statusFilter === status}
              className={`approvals-tab ${statusFilter === status ? "active" : ""}`}
              onClick={() => setStatusFilter(status)}
            >
              {status}
              <span>{counts[status]}</span>
            </button>
          ))}
        </div>

        <div className="approvals-toolbar-controls">
          <label className="approvals-search">
            <Search size={15} />
            <input
              type="search"
              placeholder="Search requests, events, people..."
              aria-label="Search requests"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <select
            className="approvals-sort"
            aria-label="Sort requests"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value)}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* -------------------- Workspace -------------------- */}

      <section className="approvals-workspace">
        {/* Queue */}

        <aside className="approvals-queue" aria-label="Request queue">
          <div className="approvals-queue-heading">
            <div>
              <p className="approvals-eyebrow">INBOX</p>
              <h3>Request queue</h3>
            </div>
            <span className="approvals-queue-count">{filteredExpenses.length}</span>
          </div>

          <div className="approvals-queue-list">
            {loading ? (
              <div className="approvals-queue-message">
                <div className="approvals-spinner" />
                <span>Loading requests...</span>
              </div>
            ) : filteredExpenses.length === 0 ? (
              <div className="approvals-queue-message">
                <Inbox size={26} />
                <strong>No requests found</strong>
                <span>
                  {expenses.length === 0
                    ? "There are currently no expense requests."
                    : "Try another search or status filter."}
                </span>

                {filtersActive && (
                  <button
                    type="button"
                    className="approvals-secondary-button"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              filteredExpenses.map((expense) => {
                const id = getId(expense);
                const status = normalizeStatus(expense.status);

                return (
                  <button
                    type="button"
                    key={id}
                    className={`approvals-queue-item ${
                      id === getId(selectedExpense) ? "active" : ""
                    }`}
                    onClick={() => setSelectedId(id)}
                  >
                    <div className="approvals-queue-item-top">
                      <span className="approvals-queue-category">
                        {expense.category || "Expense"}
                      </span>
                      <span className={`approvals-status status-${statusClass(status)}`}>
                        {status}
                      </span>
                    </div>

                    <strong className="approvals-queue-expense">
                      {expense.description || "Untitled expense"}
                    </strong>

                    <span className="approvals-queue-event">
                      <Building2 size={13} />
                      {expense.event_name || "Unknown event"}
                    </span>

                    <div className="approvals-queue-item-bottom">
                      <span>{expense.requested_by_name || "Unknown requester"}</span>
                      <strong>{formatMoney(expense.amount)}</strong>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="approvals-queue-footer">
            Showing {filteredExpenses.length} of {expenses.length} requests
          </div>
        </aside>

        {/* Details */}

        <section className="approvals-detail-panel" aria-live="polite">
          {!selectedExpense ? (
            <div className="approvals-detail-empty">
              <div className="approvals-detail-empty-icon">
                <FileText size={28} />
              </div>
              <h3>Select an expense request</h3>
              <p>
                Choose a request from the queue to inspect its details and
                review its approval status.
              </p>
            </div>
          ) : (
            <>
              <div className="approvals-detail-header">
                <div>
                  <p className="approvals-eyebrow">REQUEST DETAILS</p>

                  <div className="approvals-detail-title-row">
                    <h3>{selectedExpense.description || "Untitled expense"}</h3>
                    <span
                      className={`approvals-status status-${statusClass(selectedStatus)}`}
                    >
                      {selectedStatus}
                    </span>
                  </div>

                  <p className="approvals-detail-id">
                    Request ID: {getId(selectedExpense) || "Unavailable"}
                  </p>
                </div>

                <div className="approvals-detail-mark">
                  <Wallet size={20} />
                </div>
              </div>

              <div className="approvals-amount-panel">
                <div>
                  <span>Expense amount</span>
                  <strong>{formatMoney(selectedExpense.amount)}</strong>
                </div>

                <span className="approvals-amount-label">
                  <Tag size={13} />
                  {selectedExpense.category || "Uncategorized"}
                </span>
              </div>

              <div className="approvals-detail-grid">
                <section className="approvals-detail-card">
                  <div className="approvals-section-title">
                    <Building2 size={16} />
                    <h4>Event information</h4>
                  </div>

                  <div className="approvals-info-grid">
                    <InfoField
                      label="Event name"
                      value={selectedExpense.event_name || "Unknown event"}
                    />
                    <InfoField
                      label="Event date"
                      value={formatDate(selectedExpense.event_date)}
                    />
                    <InfoField
                      label="Expense date"
                      value={formatDate(selectedExpense.expense_date)}
                    />
                    <InfoField
                      label="Event ID"
                      value={selectedExpense.event_id || "Not available"}
                      muted
                    />
                  </div>
                </section>

                <section className="approvals-detail-card">
                  <div className="approvals-section-title">
                    <UserRound size={16} />
                    <h4>Request information</h4>
                  </div>

                  <div className="approvals-info-grid">
                    <InfoField
                      label="Submitted by"
                      value={
                        selectedExpense.requested_by_name ||
                        selectedExpense.requested_by ||
                        "Unknown"
                      }
                    />
                    <InfoField
                      label="Submitted on"
                      value={formatDate(selectedExpense.created_at)}
                    />
                  </div>

                  <div className="approvals-section-title approvals-subsection">
                    <Link2 size={16} />
                    <h4>Linked event item</h4>
                  </div>

                  {selectedExpense.linked_item_type ||
                  selectedExpense.linked_item_name ? (
                    <div className="approvals-linked-item">
                      <div className="approvals-linked-icon">
                        <ArrowUpRight size={17} />
                      </div>
                      <div>
                        <strong>
                          {selectedExpense.linked_item_name || "Linked item"}
                        </strong>
                        <span>{selectedExpense.linked_item_type || "Other"}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="approvals-no-linked">
                      No venue, resource or vendor is linked to this expense.
                    </div>
                  )}
                </section>
              </div>

              {selectedExpense.notes && (
                <section className="approvals-detail-section">
                  <div className="approvals-section-title">
                    <FileText size={16} />
                    <h4>Organizer notes</h4>
                  </div>
                  <div className="approvals-notes-box">{selectedExpense.notes}</div>
                </section>
              )}

              {/* Timeline */}

              <section className="approvals-detail-section">
                <div className="approvals-section-title">
                  <CalendarDays size={16} />
                  <h4>Approval timeline</h4>
                </div>

                <ol className="approvals-timeline">
                  <TimelineStep
                    state="done"
                    title="Request submitted"
                    text={`${
                      selectedExpense.requested_by_name ||
                      selectedExpense.requested_by ||
                      "Unknown requester"
                    } · ${formatDate(selectedExpense.created_at)}`}
                  />

                  {selectedStatus === "Pending" ? (
                    <TimelineStep
                      state="current"
                      title="Awaiting admin review"
                      text="An administrator needs to approve or reject this request."
                    />
                  ) : (
                    <TimelineStep
                      state={selectedStatus === "Rejected" ? "rejected" : "done"}
                      title={
                        selectedStatus === "Rejected"
                          ? "Request rejected"
                          : "Request approved"
                      }
                      text={`${
                        review.reviewer
                          ? `Reviewed by ${review.reviewer}`
                          : "Reviewer information unavailable"
                      }${review.reviewedAt ? ` · ${formatDate(review.reviewedAt)}` : ""}`}
                    />
                  )}

                  {selectedStatus === "Paid" && (
                    <TimelineStep
                      state="done"
                      title="Payment completed"
                      text="This expense has been paid."
                    />
                  )}
                </ol>

                {selectedStatus === "Rejected" && review.reason && (
                  <div className="approvals-decision-box">
                    <strong>Rejection reason</strong>
                    <p>{review.reason}</p>
                  </div>
                )}
              </section>

              {selectedStatus === "Pending" && (
                <div className="approvals-decision-area">
                  <div className="approvals-decision-copy">
                    <p className="approvals-eyebrow">ADMIN DECISION</p>
                    <h4>Review this expense request</h4>
                    <p>Verify the submitted details before approving or rejecting.</p>
                  </div>

                  <div className="approvals-decision-buttons">
                    <button
                      type="button"
                      className="approvals-danger-button"
                      onClick={() => openDecision("reject", selectedExpense)}
                      disabled={Boolean(processingId)}
                    >
                      <XCircle size={15} />
                      Reject request
                    </button>

                    <button
                      type="button"
                      className="approvals-primary-button"
                      onClick={() => openDecision("approve", selectedExpense)}
                      disabled={Boolean(processingId)}
                    >
                      <CheckCircle2 size={15} />
                      Approve request
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </section>

      {/* -------------------- Decision dialog -------------------- */}

      {decision && (
        <div
          className="approvals-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDecision();
          }}
        >
          <form
            className="approvals-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="approvals-decision-title"
            onSubmit={confirmDecision}
          >
            <p className="approvals-eyebrow">
              {decision.type === "approve" ? "CONFIRM APPROVAL" : "CONFIRM REJECTION"}
            </p>

            <h3 id="approvals-decision-title">
              {decision.type === "approve" ? "Approve this expense?" : "Reject this expense?"}
            </h3>

            <div className="approvals-modal-summary">
              <div>
                <span>Expense</span>
                <strong>{decision.expense.description || "Untitled expense"}</strong>
              </div>
              <div>
                <span>Amount</span>
                <strong>{formatMoney(decision.expense.amount)}</strong>
              </div>
            </div>

            {decision.type === "reject" && (
              <label className="approvals-modal-field">
                <span>Reason for rejection *</span>
                <textarea
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setDecisionError("");
                  }}
                  placeholder="Explain why this request is being rejected"
                  rows={4}
                  maxLength={MAX_REASON}
                  autoFocus
                />
                <small>
                  {reason.length} / {MAX_REASON}
                </small>
              </label>
            )}

            {decision.type === "approve" && (
              <p className="approvals-modal-text">
                The organizer will be notified and the expense will be marked as approved.
              </p>
            )}

            {decisionError && (
              <p className="approvals-modal-error" role="alert">
                {decisionError}
              </p>
            )}

            <div className="approvals-modal-actions">
              <button
                type="button"
                className="approvals-secondary-button"
                onClick={closeDecision}
                disabled={Boolean(processingId)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className={
                  decision.type === "approve"
                    ? "approvals-primary-button"
                    : "approvals-danger-button solid"
                }
                disabled={Boolean(processingId)}
              >
                {processingId ? (
                  <>
                    <RefreshCw size={14} className="approvals-rotating" />
                    Processing...
                  </>
                ) : decision.type === "approve" ? (
                  "Approve request"
                ) : (
                  "Reject request"
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}