import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  getEvents,
  getResourceOptimizationOverview,
  getResourceAvailability,
  getResourceOptimizationConflicts,
  getResourceRecommendations,
} from "./api";

import "./ResourceOptimization.css";

/* -------------------- Constants -------------------- */

const RESOURCE_TYPES = [
  "Audio",
  "Lighting",
  "Furniture",
  "Catering",
  "Decoration",
  "Photography",
  "Video",
  "Other",
];

const EMPTY_CONFLICTS = {
  resource_conflicts: [],
  venue_conflicts: [],
};

/* -------------------- Helpers -------------------- */

function getArray(value, keys = []) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;

  for (const key of keys) {
    if (Array.isArray(value?.[key])) return value[key];
    if (Array.isArray(value?.data?.[key])) return value.data[key];
  }

  return [];
}

function toDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() + days);

  return toDateString(date);
}

function formatPercent(value) {
  const number = Number(value);

  return Number.isFinite(number) ? `${number.toFixed(1)}%` : "0%";
}

function formatDateTime(value) {
  if (!value) return "Time unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return String(value);

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getResourceStatus(resource) {
  if (resource.overbooked) return "Overbooked";

  if (resource.availability_status === "Maintenance") {
    return "Maintenance";
  }

  if (resource.availability_status === "Unavailable") {
    return "Unavailable";
  }

  if (Number(resource.available_quantity) <= 0) {
    return "Fully allocated";
  }

  return "Available";
}

function StatusPill({ status }) {
  const tones = {
    Available: "success",
    Maintenance: "warning",
    "Fully allocated": "warning",
    Overbooked: "danger",
    Unavailable: "danger",
    "Resource conflict": "danger",
    "Venue conflict": "danger",
  };

  return (
    <span className={`ro-status ro-status-${tones[status] || "info"}`}>
      {status}
    </span>
  );
}

function Alert({ message, onDismiss }) {
  return (
    <div className="ro-alert" role="alert">
      <span>{message}</span>

      <button type="button" onClick={onDismiss} aria-label="Dismiss error">
        ×
      </button>
    </div>
  );
}

/* -------------------- Component -------------------- */

export default function ResourceOptimization() {
  const [overview, setOverview] = useState(null);
  const [availability, setAvailability] = useState([]);
  const [conflicts, setConflicts] = useState(EMPTY_CONFLICTS);
  const [events, setEvents] = useState([]);
  const [failed, setFailed] = useState({});

  const [startDate, setStartDate] = useState(() => toDateString(new Date()));
  const [endDate, setEndDate] = useState(() =>
    addDays(toDateString(new Date()), 7)
  );

  const [search, setSearch] = useState("");
  const [selectedEvent, setSelectedEvent] = useState("");
  const [resourceType, setResourceType] = useState("");
  const [quantity, setQuantity] = useState("1");

  const [recommendations, setRecommendations] = useState(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [error, setError] = useState("");
  const [recommendationError, setRecommendationError] = useState("");

  // Ignores slow responses from an older date range.
  const latestRequest = useRef(0);

  const validRange = Boolean(startDate && endDate && startDate <= endDate);

  /* -------------------- Load Data -------------------- */

  const loadData = useCallback(async () => {
    if (!validRange) return;

    const requestId = ++latestRequest.current;

    setRefreshing(true);
    setError("");

    const range = {
      start_datetime: `${startDate}T00:00:00`,
      end_datetime: `${endDate}T23:59:59`,
    };

    const [overviewResult, availabilityResult, conflictResult, eventsResult] =
      await Promise.allSettled([
        getResourceOptimizationOverview(),
        getResourceAvailability(range),
        getResourceOptimizationConflicts(range),
        getEvents(),
      ]);

    if (requestId !== latestRequest.current) return;

    const nextFailed = {
      overview: overviewResult.status === "rejected",
      availability: availabilityResult.status === "rejected",
      conflicts: conflictResult.status === "rejected",
      events: eventsResult.status === "rejected",
    };

    setFailed(nextFailed);

    setOverview(nextFailed.overview ? null : overviewResult.value);

    setAvailability(
      nextFailed.availability
        ? []
        : getArray(availabilityResult.value, ["resources", "items"])
    );

    setConflicts(
      nextFailed.conflicts
        ? EMPTY_CONFLICTS
        : conflictResult.value || EMPTY_CONFLICTS
    );

    setEvents(
      nextFailed.events
        ? []
        : getArray(eventsResult.value, ["events", "items"])
    );

    const failedNames = Object.keys(nextFailed).filter(
      (key) => nextFailed[key]
    );

    if (failedNames.length > 0) {
      setError(
        `Unable to load: ${failedNames.join(", ")}. Check the backend and refresh.`
      );
    }

    setLoading(false);
    setRefreshing(false);
  }, [startDate, endDate, validRange]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  /* -------------------- Derived Data -------------------- */

  const summary = overview?.summary || {};
  const statValue = (value) => (failed.overview ? "—" : value ?? 0);

  const chartData = useMemo(
    () =>
      getArray(overview, ["resources"])
        .map((resource) => ({
          name: resource.name || "Resource",
          utilization: Number(resource.utilization_percentage || 0),
        }))
        .sort((a, b) => b.utilization - a.utilization)
        .slice(0, 8),
    [overview]
  );

  const filteredAvailability = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return availability;

    return availability.filter(
      (resource) =>
        String(resource.name || "").toLowerCase().includes(term) ||
        String(resource.type || "").toLowerCase().includes(term)
    );
  }, [availability, search]);

  const unusedResources = getArray(overview, ["unused_resources"]);

  const allConflicts = [
    ...getArray(conflicts, ["resource_conflicts"]).map((conflict) => ({
      ...conflict,
      label: "Resource conflict",
      title: conflict.resource_name,
    })),
    ...getArray(conflicts, ["venue_conflicts"]).map((conflict) => ({
      ...conflict,
      label: "Venue conflict",
      title: conflict.venue_name,
    })),
  ];

  const resourceRecommendations = getArray(recommendations, [
    "resource_recommendations",
  ]);

  const venueRecommendations = getArray(recommendations, [
    "venue_recommendations",
  ]);

  /* -------------------- Recommendations -------------------- */

  async function handleRecommendations(event) {
    event.preventDefault();

    setRecommendationError("");
    setRecommendations(null);
    setRecommendationLoading(true);

    try {
      const result = await getResourceRecommendations({
        event_id: selectedEvent || null,
        required_resource_types: resourceType ? [resourceType] : [],
        quantity_per_resource: Number(quantity),
      });

      setRecommendations(result);
    } catch (err) {
      setRecommendationError(
        err?.message || "Unable to generate resource recommendations."
      );
    } finally {
      setRecommendationLoading(false);
    }
  }

  /* -------------------- Render -------------------- */

  return (
    <section className="ro-page">
      <header className="ro-page-header">
        <p className="ro-eyebrow">RESOURCE OPTIMIZATION</p>
        <h2>Resource Utilization</h2>
        <p className="ro-subtitle">
          Monitor inventory, detect scheduling conflicts, and find suitable
          resources for your events.
        </p>
      </header>

      {error && <Alert message={error} onDismiss={() => setError("")} />}

      {/* -------------------- Toolbar -------------------- */}

      <section className="ro-toolbar">
        <label>
          <span>Start date</span>
          <input
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </label>

        <label>
          <span>End date</span>
          <input
            type="date"
            min={startDate}
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
          />
        </label>

        <button
          type="button"
          className="ro-secondary-button"
          onClick={loadData}
          disabled={refreshing || !validRange}
        >
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>

        <p className={validRange ? "ro-toolbar-note" : "ro-toolbar-error"}>
          {validRange
            ? "Availability and conflict checks use this date range. Overview utilization is based on existing event assignments."
            : "Choose a start date and an end date that is on or after it."}
        </p>
      </section>

      {loading ? (
        <div className="ro-empty ro-loading">
          Loading resource optimization...
        </div>
      ) : (
        <>
          {/* -------------------- Stats -------------------- */}

          <section className="ro-stat-grid">
            <article className="ro-card">
              <span>Total resources</span>
              <strong>{statValue(summary.total_resources)}</strong>
              <small>
                {statValue(summary.total_inventory_quantity)} total units
              </small>
            </article>

            <article className="ro-card">
              <span>Planned allocations</span>
              <strong>{statValue(summary.planned_allocations)}</strong>
              <small>
                {failed.overview
                  ? "—"
                  : formatPercent(summary.planned_utilization_percentage)}{" "}
                planned utilization
              </small>
            </article>

            <article className="ro-card">
              <span>Unused resources</span>
              <strong>{statValue(summary.unused_resources_count)}</strong>
              <small>Currently without assignments</small>
            </article>

            <article className="ro-card">
              <span>Overbooked resources</span>
              <strong>{statValue(summary.overbooked_resources_count)}</strong>
              <small>Inventory allocation warnings</small>
            </article>
          </section>

          {/* -------------------- Chart and Unused -------------------- */}

          <div className="ro-content-grid">
            <article className="ro-panel">
              <div className="ro-panel-heading">
                <div>
                  <h3>Utilization chart</h3>
                  <p>Top resources by planned utilization</p>
                </div>
              </div>

              {chartData.length === 0 ? (
                <div className="ro-empty">
                  No resource utilization data available.
                </div>
              ) : (
                <div className="ro-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      margin={{ top: 8, right: 8, left: -16, bottom: 8 }}
                    >
                      <CartesianGrid
                        stroke="#edf1ec"
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="name"
                        angle={-25}
                        textAnchor="end"
                        interval={0}
                        height={60}
                        tick={{ fontSize: 10, fill: "#7a918b" }}
                        axisLine={{ stroke: "#e2e9e1" }}
                        tickLine={false}
                      />
                      <YAxis
                        unit="%"
                        tick={{ fontSize: 10, fill: "#7a918b" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: "#eaf5ef" }}
                        formatter={(value) => [
                          formatPercent(value),
                          "Utilization",
                        ]}
                      />
                      <Bar
                        dataKey="utilization"
                        fill="#258773"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={40}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </article>

            <article className="ro-panel">
              <div className="ro-panel-heading">
                <div>
                  <h3>Unused resources</h3>
                  <p>Resources with no current assignments</p>
                </div>
                <span className="ro-count">{unusedResources.length}</span>
              </div>

              {unusedResources.length === 0 ? (
                <div className="ro-empty">No unused resources found.</div>
              ) : (
                <div className="ro-details ro-scroll">
                  {unusedResources.map((resource, index) => (
                    <p key={resource.id || resource._id || index}>
                      <span>
                        <strong>{resource.name}</strong>
                        {resource.type}
                      </span>
                      <strong>Qty: {resource.quantity ?? 0}</strong>
                    </p>
                  ))}
                </div>
              )}
            </article>
          </div>

          {/* -------------------- Availability -------------------- */}

          <section className="ro-panel">
            <div className="ro-panel-heading">
              <div>
                <h3>Resource availability</h3>
                <p>Inventory status during the selected date range</p>
              </div>

              <input
                type="search"
                className="ro-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search resources..."
                aria-label="Search resources"
              />
            </div>

            <div className="ro-table-wrap">
              <table className="ro-table">
                <thead>
                  <tr>
                    <th>Resource</th>
                    <th>Type</th>
                    <th>Total</th>
                    <th>Allocated</th>
                    <th>Available</th>
                    <th>Utilization</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredAvailability.map((resource, index) => (
                    <tr key={resource.id || resource._id || index}>
                      <td>
                        <strong>{resource.name}</strong>
                      </td>
                      <td>{resource.type || "Other"}</td>
                      <td>{resource.quantity ?? 0}</td>
                      <td>{resource.allocated_quantity ?? 0}</td>
                      <td>{resource.available_quantity ?? 0}</td>
                      <td>
                        <div className="ro-util">
                          <span>
                            {formatPercent(resource.utilization_percentage)}
                          </span>
                          <div className="ro-util-track">
                            <div
                              className="ro-util-fill"
                              style={{
                                width: `${Math.min(
                                  Number(
                                    resource.utilization_percentage || 0
                                  ),
                                  100
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      </td>
                      <td>
                        <StatusPill status={getResourceStatus(resource)} />
                      </td>
                    </tr>
                  ))}

                  {filteredAvailability.length === 0 && (
                    <tr>
                      <td colSpan="7" className="ro-empty-cell">
                        {failed.availability
                          ? "Availability could not be loaded."
                          : "No matching resources found."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* -------------------- Recommendations -------------------- */}

          <section className="ro-panel">
            <div className="ro-panel-heading">
              <div>
                <h3>Resource recommendations</h3>
                <p>Find available resources and suitable venues for an event.</p>
              </div>
            </div>

            <form className="ro-form" onSubmit={handleRecommendations}>
              <label>
                Event
                <select
                  value={selectedEvent}
                  onChange={(event) => setSelectedEvent(event.target.value)}
                >
                  <option value="">Choose an event (optional)</option>

                  {events.map((event, index) => {
                    const id = event.id || event._id;

                    return (
                      <option key={id || index} value={id}>
                        {event.name ||
                          event.title ||
                          event.event_name ||
                          "Untitled event"}
                      </option>
                    );
                  })}
                </select>
              </label>

              <label>
                Resource type
                <select
                  value={resourceType}
                  onChange={(event) => setResourceType(event.target.value)}
                >
                  <option value="">All resource types</option>

                  {RESOURCE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Quantity per resource
                <input
                  type="number"
                  min="1"
                  max="10000"
                  step="1"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  required
                />
              </label>

              <button
                type="submit"
                className="ro-primary-button"
                disabled={recommendationLoading}
              >
                {recommendationLoading ? "Finding..." : "Find recommendations"}
              </button>
            </form>

            {recommendationError && (
              <Alert
                message={recommendationError}
                onDismiss={() => setRecommendationError("")}
              />
            )}

            {recommendations && (
              <div className="ro-results">
                <h4>Available resources ({resourceRecommendations.length})</h4>

                {resourceRecommendations.length === 0 ? (
                  <div className="ro-empty">
                    No matching resources are available for this request.
                  </div>
                ) : (
                  <div className="ro-card-grid">
                    {resourceRecommendations.map((item, index) => (
                      <article
                        className="ro-card"
                        key={item.resource_id || index}
                      >
                        <StatusPill status="Available" />
                        <h5>{item.resource_name}</h5>
                        <small>{item.resource_type}</small>
                        <p>{item.reason}</p>
                      </article>
                    ))}
                  </div>
                )}

                <h4>Available venues ({venueRecommendations.length})</h4>

                {venueRecommendations.length === 0 ? (
                  <div className="ro-empty">
                    No available venues matched the event.
                  </div>
                ) : (
                  <div className="ro-card-grid">
                    {venueRecommendations.map((venue, index) => (
                      <article className="ro-card" key={venue.id || index}>
                        <StatusPill status="Available" />
                        <h5>{venue.name}</h5>
                        <small>
                          Capacity: {venue.capacity ?? "Not specified"}
                        </small>
                        <p>{venue.reason}</p>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* -------------------- Conflicts -------------------- */}

          <section className="ro-panel">
            <div className="ro-panel-heading">
              <div>
                <h3>Conflict detection</h3>
                <p>
                  Resource and venue scheduling conflicts in the selected date
                  range.
                </p>
              </div>
              <span className="ro-count">
                {failed.conflicts ? "—" : allConflicts.length}
              </span>
            </div>

            {failed.conflicts ? (
              <div className="ro-empty">
                Conflict check unavailable. Refresh to try again.
              </div>
            ) : allConflicts.length === 0 ? (
              <div className="ro-success">
                <strong>No conflicts detected</strong>
                <p>No resource or venue overlaps were found in this date range.</p>
              </div>
            ) : (
              <div className="ro-card-grid">
                {allConflicts.map((conflict, index) => (
                  <article className="ro-card" key={`${conflict.label}-${index}`}>
                    <StatusPill status={conflict.label} />
                    <h5>{conflict.title}</h5>
                    <p>{conflict.message}</p>
                    <small>
                      {formatDateTime(conflict.overlap_start)} –{" "}
                      {formatDateTime(conflict.overlap_end)}
                    </small>
                  </article>
                ))}
              </div>
            )}
          </section>

          <p className="ro-note">
            Utilization is calculated from the current event-resource
            assignments. Your existing event model stores resource IDs without
            allocation quantities, so each assignment is counted as one unit.
            Verify quantities before making operational allocation decisions.
          </p>
        </>
      )}
    </section>
  );
}