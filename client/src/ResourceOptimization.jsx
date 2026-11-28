
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  RefreshCw,
  Search,
  ShieldAlert,
  Wrench,
  XCircle,
} from "lucide-react";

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

function extractArray(value, keys = []) {
  if (Array.isArray(value)) return value;

  for (const key of keys) {
    if (Array.isArray(value?.[key])) {
      return value[key];
    }
  }

  return [];
}

function todayString() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() + days);

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatPercent(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "0%";

  return `${number.toFixed(1)}%`;
}

function formatDateTime(value) {
  if (!value) return "Time unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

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
  const normalized = String(status || "").toLowerCase();

  let className = "ro-status";

  if (
    normalized.includes("overbook") ||
    normalized.includes("unavailable")
  ) {
    className += " ro-status-danger";
  } else if (
    normalized.includes("maintenance") ||
    normalized.includes("fully")
  ) {
    className += " ro-status-warning";
  } else {
    className += " ro-status-success";
  }

  return <span className={className}>{status}</span>;
}

export default function ResourceOptimization({ user }) {
  const [overview, setOverview] = useState(null);
  const [availability, setAvailability] = useState([]);
  const [conflicts, setConflicts] = useState({
    resource_conflicts: [],
    venue_conflicts: [],
  });
  const [events, setEvents] = useState([]);

  const [startDate, setStartDate] = useState(todayString());
  const [endDate, setEndDate] = useState(
    addDays(todayString(), 7)
  );

  const [search, setSearch] = useState("");
  const [selectedEvent, setSelectedEvent] = useState("");
  const [resourceType, setResourceType] = useState("");
  const [quantity, setQuantity] = useState(1);

  const [recommendations, setRecommendations] = useState(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [recommendationLoading, setRecommendationLoading] =
    useState(false);
  const [error, setError] = useState("");
  const [recommendationError, setRecommendationError] =
    useState("");

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const start_datetime = `${startDate}T00:00:00`;
      const end_datetime = `${endDate}T23:59:59`;

      const results = await Promise.allSettled([
        getResourceOptimizationOverview(),
        getResourceAvailability({
          start_datetime,
          end_datetime,
        }),
        getResourceOptimizationConflicts({
          start_datetime,
          end_datetime,
        }),
        getEvents(),
      ]);

      const [overviewResult, availabilityResult, conflictResult, eventsResult] =
        results;

      if (overviewResult.status === "fulfilled") {
        setOverview(overviewResult.value);
      } else {
        throw overviewResult.reason;
      }

      if (availabilityResult.status === "fulfilled") {
        setAvailability(
          extractArray(
            availabilityResult.value,
            ["resources", "items", "data"]
          )
        );
      } else {
        setAvailability([]);
      }

      if (conflictResult.status === "fulfilled") {
        setConflicts(conflictResult.value || {
          resource_conflicts: [],
          venue_conflicts: [],
        });
      } else {
        setConflicts({
          resource_conflicts: [],
          venue_conflicts: [],
        });
      }

      if (eventsResult.status === "fulfilled") {
        setEvents(
          extractArray(
            eventsResult.value,
            ["events", "items", "data"]
          )
        );
      } else {
        setEvents([]);
      }
    } catch (err) {
      setError(
        err?.message ||
        "Unable to load resource optimization data."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summary = overview?.summary || {};

  const chartData = useMemo(() => {
    return extractArray(overview, ["resources"])
      .map((resource) => ({
        name: resource.name || "Resource",
        utilization: Number(
          resource.utilization_percentage || 0
        ),
      }))
      .sort((a, b) => b.utilization - a.utilization)
      .slice(0, 8);
  }, [overview]);

  const filteredAvailability = useMemo(() => {
    const term = search.trim().toLowerCase();

    return availability.filter((resource) => {
      if (!term) return true;

      return (
        String(resource.name || "").toLowerCase().includes(term) ||
        String(resource.type || "").toLowerCase().includes(term)
      );
    });
  }, [availability, search]);

  const resourceConflicts = extractArray(conflicts, [
    "resource_conflicts",
  ]);

  const venueConflicts = extractArray(conflicts, [
    "venue_conflicts",
  ]);

  const unusedResources = extractArray(overview, [
    "unused_resources",
  ]);

  const handleRecommendations = async (event) => {
    event.preventDefault();

    setRecommendationError("");
    setRecommendations(null);
    setRecommendationLoading(true);

    try {
      const payload = {
        event_id: selectedEvent || null,
        required_resource_types: resourceType
          ? [resourceType]
          : [],
        quantity_per_resource: Number(quantity),
      };

      const result = await getResourceRecommendations(payload);
      setRecommendations(result);
    } catch (err) {
      setRecommendationError(
        err?.message ||
        "Unable to generate resource recommendations."
      );
    } finally {
      setRecommendationLoading(false);
    }
  };

  const resourceRecommendationList = extractArray(
    recommendations,
    ["resource_recommendations"]
  );

  const venueRecommendationList = extractArray(
    recommendations,
    ["venue_recommendations"]
  );

  if (loading) {
    return (
      <main className="ro-page">
        <div className="ro-loading">
          <RefreshCw size={22} className="ro-spin" />
          <p>Loading resource optimization...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="ro-page">
      <header className="ro-header">
        <div>
          <div className="ro-eyebrow">
            <Activity size={15} />
            MILESTONE 4 · RESOURCE OPTIMIZATION
          </div>

          <h2>Resource Utilization</h2>

          <p>
            Monitor inventory, detect scheduling conflicts
            and find suitable resources for your events.
          </p>
        </div>

        <button
          type="button"
          className="ro-refresh"
          onClick={() => loadData(true)}
          disabled={refreshing}
        >
          <RefreshCw
            size={16}
            className={refreshing ? "ro-spin" : ""}
          />
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </header>

      {error && (
        <div className="ro-alert ro-alert-danger">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      <section className="ro-filter-panel">
        <div className="ro-filter-title">
          <CalendarDays size={17} />
          <strong>Availability date range</strong>
        </div>

        <div className="ro-date-fields">
          <label>
            <span>Start date</span>
            <input
              type="date"
              value={startDate}
              onChange={(event) =>
                setStartDate(event.target.value)
              }
            />
          </label>

          <label>
            <span>End date</span>
            <input
              type="date"
              min={startDate}
              value={endDate}
              onChange={(event) =>
                setEndDate(event.target.value)
              }
            />
          </label>
        </div>

        <p>
          Availability and conflict checks use this date range.
          Overview utilization is based on existing event assignments.
        </p>
      </section>

      <section className="ro-stat-grid">
        <article className="ro-stat-card">
          <div className="ro-stat-icon ro-icon-green">
            <Activity size={20} />
          </div>
          <span>Total resources</span>
          <strong>{summary.total_resources ?? 0}</strong>
          <small>
            {summary.total_inventory_quantity ?? 0} total units
          </small>
        </article>

        <article className="ro-stat-card">
          <div className="ro-stat-icon ro-icon-blue">
            <CheckCircle2 size={20} />
          </div>
          <span>Planned allocations</span>
          <strong>{summary.planned_allocations ?? 0}</strong>
          <small>
            {formatPercent(
              summary.planned_utilization_percentage
            )} planned utilization
          </small>
        </article>

        <article className="ro-stat-card">
          <div className="ro-stat-icon ro-icon-orange">
            <Wrench size={20} />
          </div>
          <span>Unused resources</span>
          <strong>{summary.unused_resources_count ?? 0}</strong>
          <small>Currently without assignments</small>
        </article>

        <article className="ro-stat-card">
          <div className="ro-stat-icon ro-icon-red">
            <ShieldAlert size={20} />
          </div>
          <span>Overbooked resources</span>
          <strong>
            {summary.overbooked_resources_count ?? 0}
          </strong>
          <small>Inventory allocation warnings</small>
        </article>
      </section>

      <section className="ro-content-grid">
        <article className="ro-panel ro-chart-panel">
          <div className="ro-panel-heading">
            <div>
              <h3>Resource utilization</h3>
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
                  margin={{
                    top: 8,
                    right: 12,
                    left: -18,
                    bottom: 35,
                  }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                    height={55}
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    unit="%"
                  />
                  <Tooltip
                    formatter={(value) => [
                      `${Number(value).toFixed(1)}%`,
                      "Utilization",
                    ]}
                  />
                  <Bar
                    dataKey="utilization"
                    fill="#23866d"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        <article className="ro-panel ro-unused-panel">
          <div className="ro-panel-heading">
            <div>
              <h3>Unused resources</h3>
              <p>Resources with no current assignments</p>
            </div>
            <span className="ro-count">
              {unusedResources.length}
            </span>
          </div>

          {unusedResources.length === 0 ? (
            <div className="ro-empty">
              No unused resources found.
            </div>
          ) : (
            <div className="ro-unused-list">
              {unusedResources.slice(0, 6).map((resource) => (
                <div
                  className="ro-unused-item"
                  key={resource.id}
                >
                  <div>
                    <strong>{resource.name}</strong>
                    <span>{resource.type}</span>
                  </div>
                  <small>
                    Qty: {resource.quantity ?? 0}
                  </small>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      <section className="ro-panel">
        <div className="ro-panel-heading ro-table-heading">
          <div>
            <h3>Resource availability</h3>
            <p>
              Inventory status during the selected date range
            </p>
          </div>

          <label className="ro-search">
            <Search size={16} />
            <input
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              placeholder="Search resources..."
            />
          </label>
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
              {filteredAvailability.map((resource) => (
                <tr key={resource.id}>
                  <td>
                    <strong>{resource.name}</strong>
                  </td>
                  <td>{resource.type || "Other"}</td>
                  <td>{resource.quantity ?? 0}</td>
                  <td>{resource.allocated_quantity ?? 0}</td>
                  <td>{resource.available_quantity ?? 0}</td>
                  <td>
                    <div className="ro-util-cell">
                      <span>
                        {formatPercent(
                          resource.utilization_percentage
                        )}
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
                    <StatusPill
                      status={getResourceStatus(resource)}
                    />
                  </td>
                </tr>
              ))}

              {filteredAvailability.length === 0 && (
                <tr>
                  <td colSpan="7" className="ro-empty-cell">
                    No matching resources found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ro-panel">
        <div className="ro-panel-heading">
          <div>
            <h3>Resource recommendations</h3>
            <p>
              Find available resources and suitable venues
              for an event.
            </p>
          </div>
        </div>

        <form
          className="ro-recommendation-form"
          onSubmit={handleRecommendations}
        >
          <label>
            <span>Event</span>
            <select
              value={selectedEvent}
              onChange={(event) =>
                setSelectedEvent(event.target.value)
              }
            >
              <option value="">
                Choose an event (optional)
              </option>

              {events.map((event) => (
                <option
                  key={event.id || event._id}
                  value={event.id || event._id}
                >
                  {event.name || "Untitled event"}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Resource type</span>
            <select
              value={resourceType}
              onChange={(event) =>
                setResourceType(event.target.value)
              }
            >
              <option value="">All resource types</option>
              <option value="Audio">Audio</option>
              <option value="Lighting">Lighting</option>
              <option value="Furniture">Furniture</option>
              <option value="Catering">Catering</option>
              <option value="Decoration">Decoration</option>
              <option value="Photography">Photography</option>
              <option value="Video">Video</option>
              <option value="Other">Other</option>
            </select>
          </label>

          <label>
            <span>Quantity per resource</span>
            <input
              type="number"
              min="1"
              max="10000"
              value={quantity}
              onChange={(event) =>
                setQuantity(event.target.value)
              }
            />
          </label>

          <button
            type="submit"
            className="ro-primary-button"
            disabled={recommendationLoading}
          >
            {recommendationLoading
              ? "Finding..."
              : "Find recommendations"}
          </button>
        </form>

        {recommendationError && (
          <div className="ro-alert ro-alert-danger">
            <AlertTriangle size={18} />
            {recommendationError}
          </div>
        )}

        {recommendations && (
          <div className="ro-recommendation-results">
            <h4>
              Available resources (
              {resourceRecommendationList.length})
            </h4>

            {resourceRecommendationList.length === 0 ? (
              <p className="ro-empty">
                No matching resources are available for this request.
              </p>
            ) : (
              <div className="ro-recommendation-list">
                {resourceRecommendationList.map((item) => (
                  <div
                    className="ro-recommendation-item"
                    key={item.resource_id}
                  >
                    <div>
                      <strong>{item.resource_name}</strong>
                      <span>{item.resource_type}</span>
                      <p>{item.reason}</p>
                    </div>
                    <StatusPill status="Available" />
                  </div>
                ))}
              </div>
            )}

            <h4>
              Available venues (
              {venueRecommendationList.length})
            </h4>

            {venueRecommendationList.length === 0 ? (
              <p className="ro-empty">
                No available venues matched the event.
              </p>
            ) : (
              <div className="ro-recommendation-list">
                {venueRecommendationList.map((venue) => (
                  <div
                    className="ro-recommendation-item"
                    key={venue.id}
                  >
                    <div>
                      <strong>{venue.name}</strong>
                      <span>
                        Capacity: {venue.capacity ?? "Not specified"}
                      </span>
                      <p>{venue.reason}</p>
                    </div>
                    <StatusPill status="Available" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="ro-panel">
        <div className="ro-panel-heading">
          <div>
            <h3>Conflict detection</h3>
            <p>
              Resource and venue scheduling conflicts
              in the selected date range.
            </p>
          </div>
          <span className="ro-count ro-count-danger">
            {resourceConflicts.length + venueConflicts.length}
          </span>
        </div>

        {resourceConflicts.length === 0 &&
        venueConflicts.length === 0 ? (
          <div className="ro-success-empty">
            <CheckCircle2 size={22} />
            <div>
              <strong>No conflicts detected</strong>
              <p>
                No resource or venue overlaps were found
                in this date range.
              </p>
            </div>
          </div>
        ) : (
          <div className="ro-conflict-list">
            {resourceConflicts.map((conflict, index) => (
              <div
                className="ro-conflict-item"
                key={`resource-${index}`}
              >
                <AlertTriangle size={18} />
                <div>
                  <strong>
                    {conflict.resource_name}
                  </strong>
                  <p>{conflict.message}</p>
                  <small>
                    {formatDateTime(conflict.overlap_start)}
                    {" – "}
                    {formatDateTime(conflict.overlap_end)}
                  </small>
                </div>
              </div>
            ))}

            {venueConflicts.map((conflict, index) => (
              <div
                className="ro-conflict-item"
                key={`venue-${index}`}
              >
                <XCircle size={18} />
                <div>
                  <strong>{conflict.venue_name}</strong>
                  <p>{conflict.message}</p>
                  <small>
                    {formatDateTime(conflict.overlap_start)}
                    {" – "}
                    {formatDateTime(conflict.overlap_end)}
                  </small>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="ro-footnote">
        Utilization is calculated from the current event-resource
        assignments. Your existing event model stores resource IDs
        without allocation quantities, so each assignment is counted
        as one unit. Verify quantities before making operational
        allocation decisions.
      </p>
    </main>
  );
}
