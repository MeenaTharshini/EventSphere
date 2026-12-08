import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import * as api from "./api";
import "./Notifications.css";

/* -------------------- Constants -------------------- */

const POLLING_INTERVAL = 10000;
const RECENT_PREVIEW_COUNT = 5;
const APPROVAL_PREVIEW_COUNT = 5;

/* -------------------- General Helpers -------------------- */

function getArray(response, keys = []) {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.data)) return response.data;

  for (const key of keys) {
    if (Array.isArray(response?.[key])) return response[key];
    if (Array.isArray(response?.data?.[key])) return response.data[key];
  }

  return [];
}

function getEventId(event) {
  const id = event?.id ?? event?._id ?? event?.event_id;
  return id == null ? "" : String(id);
}

function getEventName(event) {
  return event?.name ?? event?.title ?? event?.event_name ?? "Untitled event";
}

function getNotificationId(item) {
  const id = item?.id ?? item?._id;
  return id == null ? "" : String(id);
}

function getNotificationDate(notification) {
  const value =
    notification?.created_at ??
    notification?.timestamp ??
    notification?.date;

  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(date) {
  if (!date) return "Date unavailable";

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatTime(date) {
  if (!date) return "";

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function formatMoney(value) {
  if (value == null || value === "") return "—";

  const amount = Number(value);

  if (!Number.isFinite(amount)) return "—";

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/* -------------------- Classification -------------------- */

function getRawText(notification) {
  return `${notification?.title ?? ""} ${notification?.message ?? ""}`;
}

function getCategory(notification) {
  const type = [
    notification?.category,
    notification?.type,
    notification?.notification_type,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const content = getRawText(notification).toLowerCase();

  const isExpense = /budget|expense/.test(`${type} ${content}`);
  const isDecision = /\b(approved|rejected)\b/.test(content);

  if (
    type.includes("approval") ||
    content.includes("approval") ||
    (isExpense && isDecision)
  ) {
    return "Approval";
  }

  if (type.includes("registration") || /registration|registered/.test(content)) {
    return "Registration";
  }

  if (type.includes("ticket") || content.includes("ticket")) {
    return "Ticket";
  }

  if (isExpense) return "Budget";

  if (/event|reminder/.test(type) || content.includes("reminder")) {
    return "Event";
  }

  return "General";
}

function getTone(notification) {
  const type = String(
    notification?.notification_type ?? notification?.type ?? ""
  ).toLowerCase();

  const content = getRawText(notification).toLowerCase();

  if (/error|danger/.test(type) || /rejected|failed/.test(content)) {
    return "danger";
  }

  if (type.includes("warning") || /cancelled|canceled/.test(content)) {
    return "warning";
  }

  if (type.includes("success") || /successfully|\bapproved\b/.test(content)) {
    return "success";
  }

  return "info";
}

/* -------------------- Approval Helpers -------------------- */

function getQuotedText(text) {
  // Matching quote pairs only, so apostrophes (e.g. "isn't") are ignored.
  const match = text.match(
    /"([^"]+)"|“([^”]+)”|‘([^’]+)’|(?:^|\s)'([^']+)'(?=$|[\s.,:;!?])/
  );

  return match ? match.slice(1).find(Boolean) : "";
}

function getAmountFromText(text) {
  const match = text.match(/(?:₹|\bRs\.?|\bINR)\s*(\d[\d,]*(?:\.\d+)?)/i);

  return match ? match[1].replace(/,/g, "") : null;
}

function getApprovalRow(notification) {
  const raw = getRawText(notification);
  const content = raw.toLowerCase();

  let status = "Pending";

  if (/\brejected\b/.test(content)) {
    status = "Rejected";
  } else if (/\bapproved\b/.test(content)) {
    status = "Approved";
  }

  return {
    id: getNotificationId(notification),
    item:
      notification?.item ??
      notification?.expense_name ??
      notification?.metadata?.item ??
      (getQuotedText(raw) || notification?.title || "Approval request"),
    amount:
      notification?.amount ??
      notification?.expense_amount ??
      notification?.metadata?.amount ??
      notification?.data?.amount ??
      getAmountFromText(raw),
    status,
    date: getNotificationDate(notification),
  };
}

/* -------------------- Notifications Component -------------------- */

export default function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [events, setEvents] = useState([]);

  const [search, setSearch] = useState("");
  const [selectedEventId, setSelectedEventId] = useState("all");
  const [readFilter, setReadFilter] = useState("all");

  const [showAllRecent, setShowAllRecent] = useState(false);
  const [showAllApprovals, setShowAllApprovals] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState("");
  const [markingAll, setMarkingAll] = useState(false);

  // Kept separate so background polling does not erase action errors.
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");

  const mountedRef = useRef(false);
  const requestInProgress = useRef(false);
  const dataVersion = useRef(0);

  const error = actionError || loadError;

  /* -------------------- Load Data -------------------- */

  const loadData = useCallback(async (showRefreshing = false) => {
    if (showRefreshing) setRefreshing(true);
    if (requestInProgress.current) return;

    requestInProgress.current = true;
    const version = dataVersion.current;

    try {
      const [notificationResponse, countResponse, eventsResponse] =
        await Promise.all([
          api.getNotifications({ limit: 100, skip: 0 }),
          api.getUnreadNotificationCount(),
          typeof api.getEvents === "function"
            ? api.getEvents().catch(() => null)
            : Promise.resolve(null),
        ]);

      // Discard stale results if a notification changed during the request.
      if (!mountedRef.current || version !== dataVersion.current) return;

      const items = getArray(notificationResponse, ["notifications", "items"]);

      const sortedItems = [...items].sort(
        (a, b) =>
          (getNotificationDate(b)?.getTime() ?? 0) -
          (getNotificationDate(a)?.getTime() ?? 0)
      );

      const unread =
        countResponse?.unread_count ??
        countResponse?.data?.unread_count ??
        countResponse?.count ??
        items.filter((item) => !item?.is_read).length;

      setNotifications(sortedItems);
      setUnreadCount(Math.max(0, Number(unread) || 0));

      // Keep the previous event list if only the events request failed.
      if (eventsResponse) {
        setEvents(getArray(eventsResponse, ["events", "items"]));
      }

      setLoadError("");
    } catch (err) {
      if (mountedRef.current) {
        setLoadError(err?.message || "Unable to load notifications.");
      }
    } finally {
      requestInProgress.current = false;

      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    loadData();

    const refreshIfVisible = () => {
      if (!document.hidden) loadData();
    };

    const intervalId = window.setInterval(refreshIfVisible, POLLING_INTERVAL);

    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      mountedRef.current = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [loadData]);

  /* -------------------- Search and Filter -------------------- */

  const eventNotifications = useMemo(() => {
    if (selectedEventId === "all") return notifications;

    const knownEventIds = new Set(events.map(getEventId));

    return notifications.filter((notification) => {
      let eventId =
        notification?.event_id ??
        notification?.metadata?.event_id ??
        notification?.data?.event_id;

      // related_id may point to an expense, ticket, etc.
      if (
        eventId == null &&
        knownEventIds.has(String(notification?.related_id))
      ) {
        eventId = notification.related_id;
      }

      // General notifications stay visible.
      return eventId == null || String(eventId) === selectedEventId;
    });
  }, [notifications, events, selectedEventId]);

  const filteredNotifications = useMemo(() => {
    const query = search.trim().toLowerCase();

    return eventNotifications.filter((notification) => {
      const matchesSearch =
        !query || getRawText(notification).toLowerCase().includes(query);

      const matchesRead =
        readFilter === "all" ||
        (readFilter === "read") === Boolean(notification?.is_read);

      return matchesSearch && matchesRead;
    });
  }, [eventNotifications, search, readFilter]);

  const approvalRows = useMemo(
    () =>
      filteredNotifications
        .filter((item) => getCategory(item) === "Approval")
        .map(getApprovalRow),
    [filteredNotifications]
  );

  const stats = useMemo(
    () => ({
      total: eventNotifications.length,
      unread: eventNotifications.filter((item) => !item?.is_read).length,
      approvals: eventNotifications.filter(
        (item) => getCategory(item) === "Approval"
      ).length,
      reminders: eventNotifications.filter(
        (item) => getCategory(item) === "Event"
      ).length,
    }),
    [eventNotifications]
  );

  const visibleApprovals = showAllApprovals
    ? approvalRows
    : approvalRows.slice(0, APPROVAL_PREVIEW_COUNT);

  const visibleRecent = showAllRecent
    ? filteredNotifications
    : filteredNotifications.slice(0, RECENT_PREVIEW_COUNT);

  /* -------------------- Actions -------------------- */

  function beginAction() {
    dataVersion.current += 1;
    setActionError("");
    setSuccess("");
  }

  async function handleMarkRead(notification) {
    const id = getNotificationId(notification);

    if (!id || notification?.is_read || processingId || markingAll) return;

    beginAction();
    setProcessingId(id);

    try {
      await api.markNotificationRead(id);
      dataVersion.current += 1;

      if (!mountedRef.current) return;

      setNotifications((previous) =>
        previous.map((item) =>
          getNotificationId(item) === id ? { ...item, is_read: true } : item
        )
      );
      setUnreadCount((previous) => Math.max(0, previous - 1));
    } catch (err) {
      if (mountedRef.current) {
        setActionError(err?.message || "Unable to mark notification as read.");
      }
    } finally {
      if (mountedRef.current) setProcessingId("");
    }
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0 || markingAll || processingId) return;

    beginAction();
    setMarkingAll(true);

    try {
      await api.markAllNotificationsRead();
      dataVersion.current += 1;

      if (!mountedRef.current) return;

      setNotifications((previous) =>
        previous.map((item) => ({ ...item, is_read: true }))
      );
      setUnreadCount(0);
      setSuccess("All notifications marked as read.");
    } catch (err) {
      if (mountedRef.current) {
        setActionError(
          err?.message || "Unable to mark all notifications as read."
        );
      }
    } finally {
      if (mountedRef.current) setMarkingAll(false);
    }
  }

  async function handleDelete(notification) {
    const id = getNotificationId(notification);

    if (!id || processingId || markingAll) return;

    if (!window.confirm("Delete this notification? This cannot be undone.")) {
      return;
    }

    beginAction();
    setProcessingId(id);

    try {
      await api.deleteNotification(id);
      dataVersion.current += 1;

      if (!mountedRef.current) return;

      setNotifications((previous) =>
        previous.filter((item) => getNotificationId(item) !== id)
      );

      if (!notification?.is_read) {
        setUnreadCount((previous) => Math.max(0, previous - 1));
      }

      setSuccess("Notification deleted successfully.");
    } catch (err) {
      if (mountedRef.current) {
        setActionError(err?.message || "Unable to delete notification.");
      }
    } finally {
      if (mountedRef.current) setProcessingId("");
    }
  }

  /* -------------------- Render -------------------- */

  const emptyMessage =
    notifications.length === 0
      ? "New updates will appear here."
      : "Try changing your search or filters.";

  return (
    <section className="notifications-page">
      <header className="notifications-page-header">
        <div>
          <p className="notifications-eyebrow">WORKFLOW AUTOMATION</p>
          <h2>Notifications</h2>
          <p>Track event updates, reminders, and approvals in one place.</p>
        </div>

        <button
          type="button"
          className="notifications-primary-button"
          onClick={handleMarkAllRead}
          disabled={unreadCount === 0 || markingAll || Boolean(processingId)}
        >
          {markingAll ? "Marking..." : `Mark all read (${unreadCount})`}
        </button>
      </header>

      {error && (
        <div
          className="notifications-alert notifications-alert-error"
          role="alert"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              setActionError("");
              setLoadError("");
            }}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      {success && (
        <div
          className="notifications-alert notifications-alert-success"
          role="status"
        >
          <span>{success}</span>
          <button
            type="button"
            onClick={() => setSuccess("")}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      <section className="notifications-toolbar">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search notifications..."
          aria-label="Search notifications"
        />

        <select
          value={selectedEventId}
          onChange={(event) => setSelectedEventId(event.target.value)}
          aria-label="Filter notifications by event"
        >
          <option value="all">All events</option>
          {events.map((event, index) => {
            const id = getEventId(event);

            return (
              <option value={id} key={id || `event-${index}`}>
                {getEventName(event)}
              </option>
            );
          })}
        </select>

        <select
          value={readFilter}
          onChange={(event) => setReadFilter(event.target.value)}
          aria-label="Filter notifications by read status"
        >
          <option value="all">All statuses</option>
          <option value="unread">Unread</option>
          <option value="read">Read</option>
        </select>

        <button
          type="button"
          className="notifications-secondary-button"
          onClick={() => loadData(true)}
          disabled={loading || refreshing}
        >
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </section>

      <section className="notifications-summary-grid">
        {[
          ["Total notifications", stats.total],
          ["Unread", stats.unread],
          ["Approval alerts", stats.approvals],
          ["Event reminders", stats.reminders],
        ].map(([label, value]) => (
          <article className="notifications-summary-card" key={label}>
            <span>{label}</span>
            <strong>{loading ? "—" : value}</strong>
          </article>
        ))}
      </section>

      {loading ? (
        <div className="notifications-empty">Loading notifications...</div>
      ) : (
        <div className="notifications-sections">
          {/* Recent notifications */}
          <section className="notifications-section">
            <div className="notifications-section-heading">
              <h3>Recent notifications</h3>

              {filteredNotifications.length > RECENT_PREVIEW_COUNT && (
                <button
                  type="button"
                  className="notifications-secondary-button"
                  onClick={() => setShowAllRecent((value) => !value)}
                >
                  {showAllRecent ? "Show less" : "View all"}
                </button>
              )}
            </div>

            {visibleRecent.length === 0 ? (
              <div className="notifications-empty">
                <h3>No notifications found</h3>
                <p>{emptyMessage}</p>
              </div>
            ) : (
              <ul className="notifications-list">
                {visibleRecent.map((notification, index) => {
                  const id = getNotificationId(notification);
                  const isRead = Boolean(notification?.is_read);
                  const busy = Boolean(id) && processingId === id;
                  const createdAt = getNotificationDate(notification);

                  return (
                    <li
                      key={id || `notification-${index}`}
                      className={`notifications-card ${
                        isRead ? "" : "is-unread"
                      }`}
                    >
                      <div className="notifications-card-top">
                        <span
                          className={`notifications-badge tone-${getTone(
                            notification
                          )}`}
                        >
                          {getCategory(notification)}
                        </span>

                        <span className="notifications-card-date">
                          {formatDate(createdAt)}
                          {createdAt && ` · ${formatTime(createdAt)}`}
                        </span>
                      </div>

                      <h4>
                        {notification?.title || "Notification"}
                        {!isRead && (
                          <span className="notifications-unread-label">
                            Unread
                          </span>
                        )}
                      </h4>

                      <p>{notification?.message || "You have a new update."}</p>

                      <div className="notifications-card-actions">
                        {!isRead && (
                          <button
                            type="button"
                            className="notifications-secondary-button"
                            onClick={() => handleMarkRead(notification)}
                            disabled={Boolean(processingId) || markingAll}
                          >
                            Mark as read
                          </button>
                        )}

                        <button
                          type="button"
                          className="notifications-danger-button"
                          onClick={() => handleDelete(notification)}
                          disabled={Boolean(processingId) || markingAll}
                        >
                          {busy ? "Please wait..." : "Delete"}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Approval notifications */}
          <section className="notifications-section">
            <div className="notifications-section-heading">
              <h3>Approval notifications</h3>

              {approvalRows.length > APPROVAL_PREVIEW_COUNT && (
                <button
                  type="button"
                  className="notifications-secondary-button"
                  onClick={() => setShowAllApprovals((value) => !value)}
                >
                  {showAllApprovals ? "Show less" : "View all"}
                </button>
              )}
            </div>

            {approvalRows.length === 0 ? (
              <div className="notifications-empty">
                <p>No approval notifications found.</p>
              </div>
            ) : (
              <div className="notifications-table-wrap">
                <table className="notifications-table">
                  <thead>
                    <tr>
                      <th>Expense item</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleApprovals.map((row, index) => (
                      <tr key={row.id || `approval-${index}`}>
                        <td>{row.item}</td>
                        <td>{formatMoney(row.amount)}</td>
                        <td>
                          <span
                            className={`notifications-badge approval-${row.status.toLowerCase()}`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td>{formatDate(row.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <p className="notifications-note">
        Notifications refresh automatically every 10 seconds while this page is
        open. Event reminders appear when the backend scheduler creates them.
      </p>
    </section>
  );
}