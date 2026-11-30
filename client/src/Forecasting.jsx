import { useCallback, useEffect, useRef, useState } from "react";

import { getAttendanceForecast } from "./api";

import "./Forecasting.css";

/* -------------------- Constants -------------------- */

const PERIOD_OPTIONS = [
  { value: 1, label: "Past 1 month" },
  { value: 3, label: "Past 3 months" },
  { value: 6, label: "Past 6 months" },
  { value: 12, label: "Past 12 months" },
];

const PLANNING_BUFFER = 0.15;

const STATUS_WARNING = "capacity may be insufficient";
const STATUS_GOOD = "capacity sufficient";

/* -------------------- Helpers -------------------- */

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatNumber(value) {
  return toNumber(value).toLocaleString("en-IN");
}

function getErrorMessage(error, fallback) {
  const message = error?.message;

  return typeof message === "string" && message.trim()
    ? message
    : fallback;
}

function formatDate(value) {
  if (!value) return "Date not set";

  const dateString = String(value).slice(0, 10);

  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateString)
    ? (() => {
        const [year, month, day] = dateString.split("-").map(Number);
        return new Date(year, month - 1, day);
      })()
    : new Date(value);

  if (Number.isNaN(date.getTime())) return String(value);

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getVenueStatusType(status) {
  const value = String(status || "").trim().toLowerCase();

  if (value === STATUS_WARNING) return "warning";
  if (value === STATUS_GOOD) return "good";

  return "neutral";
}

function getPlanningEstimate(item) {
  const planning = toNumber(item?.planning_attendance);

  if (planning > 0) return planning;

  return Math.ceil(
    toNumber(item?.expected_attendance) * (1 + PLANNING_BUFFER)
  );
}

function getEventKey(item, index) {
  return item?.event_id ?? `${item?.event_name ?? "event"}-${index}`;
}

/* -------------------- Forecasting Component -------------------- */

export default function Forecasting() {
  const [months, setMonths] = useState(6);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Ignore responses from outdated requests.
  const requestId = useRef(0);

  const loadForecast = useCallback(async (period) => {
    const currentRequest = ++requestId.current;

    setLoading(true);
    setError("");

    try {
      const response = await getAttendanceForecast(period);

      if (currentRequest !== requestId.current) return;

      setData(response?.data ?? response ?? null);
    } catch (err) {
      if (currentRequest !== requestId.current) return;

      setData(null);
      setError(
        getErrorMessage(
          err,
          "Unable to load the attendance forecast. Check that the Python backend is running."
        )
      );
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadForecast(months);
  }, [months, loadForecast]);

  const forecasts = Array.isArray(data?.forecasts) ? data.forecasts : [];

  const historicalEventCount = toNumber(data?.historical_event_count);

  const totalExpected = forecasts.reduce(
    (sum, item) => sum + toNumber(item?.expected_attendance),
    0
  );

  const capacityWarnings = forecasts.filter(
    (item) => getVenueStatusType(item?.venue_status) === "warning"
  ).length;

  const hasHistory = historicalEventCount > 0;

  const stats = [
    {
      label: "Historical Events",
      value: formatNumber(data?.historical_event_count),
    },
    {
      label: "Historical Attendance",
      value: formatNumber(data?.historical_attendance),
    },
    {
      label: "Average Attendance",
      value: formatNumber(data?.average_attendance),
    },
    {
      label: "Upcoming Expected Attendees",
      value: formatNumber(totalExpected),
    },
  ];

  /* -------------------- Render -------------------- */

  return (
    <section className="forecasting-page">
      <header className="forecasting-page-header">
        <div>
          <p className="forecasting-eyebrow">ATTENDANCE INSIGHTS</p>
          <h2>Attendance Forecasting</h2>
          <p>
            Analyze historical attendance and estimate future event
            requirements.
          </p>
        </div>

        <div className="forecasting-actions">
          <select
            value={months}
            onChange={(event) => setMonths(Number(event.target.value))}
            aria-label="Historical period"
            disabled={loading}
          >
            {PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="forecasting-secondary-button"
            onClick={() => loadForecast(months)}
            disabled={loading}
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </header>

      {error && (
        <div className="forecasting-alert forecasting-alert-error" role="alert">
          <span>{error}</span>

          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      {loading ? (
        <div className="forecasting-empty" role="status">
          <span className="forecasting-spinner" aria-hidden="true" />
          <p>Loading forecasting data...</p>
        </div>
      ) : !data ? (
        <div className="forecasting-empty">
          <h3>No forecast available</h3>
          <p>
            The forecast could not be loaded. Try refreshing the page.
          </p>
          <button
            type="button"
            className="forecasting-primary-button"
            onClick={() => loadForecast(months)}
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          {/* -------------------- Stats -------------------- */}

          <div className="forecasting-stats">
            {stats.map((stat) => (
              <article className="forecasting-stat-card" key={stat.label}>
                <span>{stat.label}</span>
                <strong>{stat.value}</strong>
              </article>
            ))}
          </div>

          {/* -------------------- Forecast Table -------------------- */}

          <section className="forecasting-section">
            <div className="forecasting-section-heading">
              <div>
                <h3>Upcoming Event Forecasts</h3>
                <p>
                  Estimates based on historical attendance for similar
                  event categories.
                </p>
              </div>

              <span className="forecasting-count">
                {forecasts.length} {forecasts.length === 1 ? "event" : "events"}
              </span>
            </div>

            {!hasHistory ? (
              <div className="forecasting-empty forecasting-empty-inner">
                <h3>Not enough historical data</h3>
                <p>
                  Complete past events and maintain their attendee counts
                  to generate forecasts.
                </p>
              </div>
            ) : forecasts.length === 0 ? (
              <div className="forecasting-empty forecasting-empty-inner">
                <h3>No upcoming events</h3>
                <p>
                  Upcoming events will appear here when they are
                  available.
                </p>
              </div>
            ) : (
              <div className="forecasting-table-wrapper">
                <table className="forecasting-table">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Date</th>
                      <th>Registered</th>
                      <th>Expected</th>
                      <th>Planning Estimate</th>
                      <th>Venue</th>
                      <th>Capacity</th>
                    </tr>
                  </thead>

                  <tbody>
                    {forecasts.map((item, index) => {
                      const statusType = getVenueStatusType(
                        item?.venue_status
                      );
                      const venueCapacity = toNumber(item?.venue_capacity);

                      return (
                        <tr key={getEventKey(item, index)}>
                          <td>
                            <strong>
                              {item?.event_name || "Untitled event"}
                            </strong>
                            <small>{item?.event_type || "Event"}</small>
                          </td>

                          <td>{formatDate(item?.event_date)}</td>

                          <td>{formatNumber(item?.current_registered)}</td>

                          <td>
                            <strong>
                              {formatNumber(item?.expected_attendance)}
                            </strong>
                          </td>

                          <td>{formatNumber(getPlanningEstimate(item))}</td>

                          <td>{item?.venue_name || "Venue not set"}</td>

                          <td>
                            <span
                              className={`forecasting-status status-${statusType}`}
                            >
                              {item?.venue_status || "Unknown"}
                            </span>

                            {venueCapacity > 0 && (
                              <small>
                                Capacity: {formatNumber(venueCapacity)}
                              </small>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* -------------------- Capacity Warning -------------------- */}

          {capacityWarnings > 0 && (
            <div className="forecasting-warning" role="status">
              <span className="forecasting-warning-icon" aria-hidden="true">
                !
              </span>

              <div>
                <strong>
                  {capacityWarnings}{" "}
                  {capacityWarnings === 1 ? "event" : "events"} may need a
                  larger venue
                </strong>
                <p>
                  Review the planning estimate and venue capacity before
                  confirming the event.
                </p>
              </div>
            </div>
          )}

          {/* -------------------- Method -------------------- */}

          <div className="forecasting-method">
            <strong>Forecast method</strong>
            <p>
              {data?.forecast_method || "Historical attendance average"}
            </p>
            <p>
              Planning estimates include a {PLANNING_BUFFER * 100}% buffer
              to help prepare venue and resource capacity.
            </p>
          </div>
        </>
      )}
    </section>
  );
}