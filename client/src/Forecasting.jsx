import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  ClipboardList,
  Laptop,
  Lightbulb,
  Package,
  RefreshCw,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { getAttendanceForecast } from "./api";
import "./Forecasting.css";

/* -------------------- Constants -------------------- */

const PERIOD_OPTIONS = [
  { value: 1, label: "Past 1 month" },
  { value: 3, label: "Past 3 months" },
  { value: 6, label: "Past 6 months" },
  { value: 12, label: "Past 12 months" },
];

const CHART_COLORS = {
  grid: "#edf1ec",
  axis: "#7a918b",
  historical: "#258773",
  forecast: "#3973b8",
};

const PIE_COLORS = ["#258773", "#3973b8", "#d99a2b", "#6bb59f", "#b74444", "#7a918b"];

const numberFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

/* -------------------- Helpers -------------------- */

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatNumber(value) {
  return numberFormatter.format(toNumber(value));
}

function formatCurrency(value) {
  return currencyFormatter.format(toNumber(value));
}

function formatDate(value) {
  if (!value) return "Date not set";

  const datePart = String(value).slice(0, 10);
  let parsed;

  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const [year, month, day] = datePart.split("-").map(Number);
    parsed = new Date(year, month - 1, day);
  } else {
    parsed = new Date(value);
  }

  if (Number.isNaN(parsed.getTime())) return String(value);

  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(value) {
  if (!value) return "just now";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "just now"
    : parsed.toLocaleString("en-IN");
}

function getErrorMessage(error) {
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;

  const message = error?.message;
  return typeof message === "string" && message.trim()
    ? message
    : "Unable to load forecasting data. Check that the Python backend is running.";
}

function getStatusClass(status) {
  const normalized = String(status || "").toLowerCase();
  if (normalized.includes("insufficient")) return "warning";
  if (normalized.includes("sufficient")) return "good";
  return "neutral";
}

function getEventKey(item, index) {
  return item?.event_id || `${item?.event_name || "event"}-${index}`;
}

function getArray(value) {
  return Array.isArray(value) ? value : [];
}

/* -------------------- Small components -------------------- */

function StatCard({ icon: Icon, label, value, helper, tone = "green" }) {
  return (
    <article className="forecasting-stat-card">
      <div className="forecasting-stat-top">
        <span className="forecasting-stat-label">{label}</span>
        <span className={`forecasting-icon-badge tone-${tone}`}>
          <Icon size={16} />
        </span>
      </div>
      <strong>{value}</strong>
      {helper && <small>{helper}</small>}
    </article>
  );
}

function PanelHeading({ icon: Icon, title, subtitle }) {
  return (
    <div className="forecasting-panel-heading">
      <span className="forecasting-icon-badge tone-green">
        <Icon size={16} />
      </span>
      <div>
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </div>
    </div>
  );
}

/* -------------------- Forecasting component -------------------- */

export default function Forecasting() {
  const [months, setMonths] = useState(6);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const loadForecast = useCallback(async (period) => {
    const request = ++requestId.current;

    setLoading(true);
    setError("");

    try {
      const response = await getAttendanceForecast(period);
      if (request !== requestId.current) return;
      setData(response?.data ?? response ?? null);
    } catch (err) {
      if (request !== requestId.current) return;
      setError(getErrorMessage(err));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadForecast(months);

    return () => {
      requestId.current += 1;
    };
  }, [months, loadForecast]);

  const forecasts = getArray(data?.forecasts);
  const monthlyTrend = getArray(data?.monthly_trend);
  const resourceDemand = getArray(data?.resource_demand);
  const dataSources = getArray(data?.data_sources);
  const insights = data?.insights || {};

  const capacityWarnings = toNumber(insights.capacity_warnings);
  const peakMonth = insights.peak_month || "";
  const growth = insights.historical_growth_percent;
  const hasGrowth = growth !== null && growth !== undefined;
  const resourcesReady =
    insights.resource_readiness === "All assigned items available";

  const resourceChartData = useMemo(
    () => resourceDemand.filter((item) => toNumber(item.quantity) > 0),
    [resourceDemand]
  );

  const stats = [
    {
      icon: Users,
      label: "Forecasted attendees",
      value: formatNumber(data?.forecasted_attendees),
      helper: `${forecasts.length} upcoming ${forecasts.length === 1 ? "event" : "events"}`,
      tone: "green",
    },
    {
      icon: Building2,
      label: "Required venues",
      value: formatNumber(data?.required_venues),
      helper: `${formatNumber(data?.unassigned_venue_events)} events without a venue`,
      tone: "blue",
    },
    {
      icon: Laptop,
      label: "Assigned equipment",
      value: formatNumber(data?.required_equipment),
      helper: `${formatNumber(data?.available_assigned_resources)} marked available`,
      tone: "teal",
    },
    {
      icon: CircleDollarSign,
      label: "Planned budget",
      value: formatCurrency(data?.estimated_budget),
      helper: "Sum of upcoming events' saved budgets",
      tone: "amber",
    },
  ];

  return (
    <section className="forecasting-page">
      <header className="forecasting-page-header">
        <div>
          <p className="forecasting-eyebrow">EVENT OPERATIONS</p>
          <h2>Forecasting</h2>
          <p>
            Estimate attendance, review resource allocations, and prepare
            budgets for upcoming events.
          </p>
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

      {/* -------------------- Toolbar -------------------- */}

      <section className="forecasting-toolbar">
        <label className="forecasting-period-field">
          <CalendarDays size={16} />
          <select
            value={months}
            onChange={(event) => setMonths(Number(event.target.value))}
            aria-label="Historical data period"
            disabled={loading}
          >
            {PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="forecasting-primary-button"
          onClick={() => loadForecast(months)}
          disabled={loading}
        >
          <RefreshCw
            size={15}
            className={loading ? "forecasting-spin-icon" : ""}
          />
          {loading ? "Analyzing..." : "Run forecast"}
        </button>
      </section>

      {/* -------------------- Content -------------------- */}

      {loading && !data ? (
        <div className="forecasting-empty" role="status">
          <span className="forecasting-spinner" aria-hidden="true" />
          <p>Loading forecasting data...</p>
        </div>
      ) : !data ? (
        <div className="forecasting-empty">
          <h3>Forecast unavailable</h3>
          <p>We couldn't retrieve the forecasting data.</p>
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
          <div className="forecasting-stats">
            {stats.map((stat) => (
              <StatCard key={stat.label} {...stat} />
            ))}
          </div>

          {!toNumber(data.historical_event_count) && (
            <div className="forecasting-notice" role="status">
              <AlertTriangle size={18} />
              <div>
                <strong>Historical attendance data is not available yet.</strong>
                <p>
                  Attendance predictions will appear after past events have
                  recorded attendee counts. Upcoming event budgets, venues, and
                  linked resources are still summarized below.
                </p>
              </div>
            </div>
          )}

          <div className="forecasting-primary-grid">
            <section className="forecasting-panel">
              <PanelHeading
                icon={BarChart3}
                title="Attendance forecast"
                subtitle={`Historical attendance and estimates for the next ${data.forecast_horizon_months || 6} months`}
              />

              {monthlyTrend.length ? (
                <div className="forecasting-chart-area">
                  <div className="forecasting-chart-legend">
                    <span>
                      <i className="legend-dot legend-historical" /> Historical
                    </span>
                    <span>
                      <i className="legend-dot legend-forecast" /> Forecast
                    </span>
                  </div>

                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart
                      data={monthlyTrend}
                      margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid
                        stroke={CHART_COLORS.grid}
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="month"
                        tick={{ fill: CHART_COLORS.axis, fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        tickFormatter={(value) => numberFormatter.format(value)}
                        tick={{ fill: CHART_COLORS.axis, fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                        width={55}
                      />
                      <Tooltip
                        formatter={(value, name) => [
                          formatNumber(value),
                          name === "historical_attendance" ? "Historical" : "Forecast",
                        ]}
                        contentStyle={{
                          border: "1px solid #e2e9e1",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                        labelStyle={{ color: "#103b34", fontWeight: 700 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="historical_attendance"
                        name="historical_attendance"
                        stroke={CHART_COLORS.historical}
                        strokeWidth={2.5}
                        dot={{ r: 3.5 }}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="forecast_attendance"
                        name="forecast_attendance"
                        stroke={CHART_COLORS.forecast}
                        strokeWidth={2.5}
                        strokeDasharray="7 5"
                        dot={{ r: 3.5 }}
                        connectNulls={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="forecasting-chart-empty">
                  Monthly attendance data will appear when event records are
                  available.
                </div>
              )}

              <div className="forecasting-chart-footnote">
                <span>{formatNumber(data.historical_event_count)} historical events</span>
                <span>Average: {formatNumber(data.average_attendance)} attendees per event</span>
              </div>
            </section>

            <section className="forecasting-panel">
              <PanelHeading
                icon={Lightbulb}
                title="Forecast insights"
                subtitle="Signals from your saved records"
              />

              <div className="forecasting-insight-list">
                <article className="forecasting-insight insight-blue">
                  <span className="forecasting-insight-icon">
                    <TrendingUp size={18} />
                  </span>
                  <div>
                    <strong>
                      {hasGrowth
                        ? `${growth > 0 ? "+" : ""}${growth}% historical trend`
                        : "Growth trend unavailable"}
                    </strong>
                    <p>
                      {hasGrowth
                        ? "Compares average monthly attendance in the recent half of the period with the previous half."
                        : "More historical months are needed to compare attendance periods."}
                    </p>
                  </div>
                </article>

                <article className="forecasting-insight insight-green">
                  <span className="forecasting-insight-icon">
                    <CalendarDays size={18} />
                  </span>
                  <div>
                    <strong>
                      {peakMonth ? `Peak forecast: ${peakMonth}` : "Not enough forecast data"}
                    </strong>
                    <p>
                      Month with the highest projected attendance among the
                      current month and next six months.
                    </p>
                  </div>
                </article>

                <article
                  className={`forecasting-insight ${capacityWarnings ? "insight-amber" : "insight-green"}`}
                >
                  <span className="forecasting-insight-icon">
                    {capacityWarnings ? (
                      <AlertTriangle size={18} />
                    ) : (
                      <CheckCircle2 size={18} />
                    )}
                  </span>
                  <div>
                    <strong>
                      {capacityWarnings
                        ? `${capacityWarnings} venue capacity warning${capacityWarnings === 1 ? "" : "s"}`
                        : "No venue capacity warnings"}
                    </strong>
                    <p>
                      {capacityWarnings
                        ? "Review events whose planning estimate exceeds the assigned venue capacity."
                        : "No assigned venue currently has a calculated capacity shortfall."}
                    </p>
                  </div>
                </article>

                <article
                  className={`forecasting-insight ${resourcesReady ? "insight-green" : "insight-amber"}`}
                >
                  <span className="forecasting-insight-icon">
                    <Package size={18} />
                  </span>
                  <div>
                    <strong>
                      {insights.resource_readiness || "Resource status unavailable"}
                    </strong>
                    <p>
                      Based on the availability of unique resources linked to
                      upcoming events.
                    </p>
                  </div>
                </article>
              </div>
            </section>
          </div>

          <div className="forecasting-secondary-grid">
            <section className="forecasting-panel">
              <PanelHeading
                icon={Package}
                title="Resource allocation"
                subtitle="Unique inventory items linked to upcoming events"
              />

              {resourceChartData.length ? (
                <div className="forecasting-resource-content">
                  <div className="forecasting-pie-wrap">
                    <ResponsiveContainer width="100%" height={200}>
                      <PieChart>
                        <Pie
                          data={resourceChartData}
                          dataKey="quantity"
                          nameKey="type"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={76}
                          paddingAngle={2}
                        >
                          {resourceChartData.map((entry, index) => (
                            <Cell
                              key={entry.type || index}
                              fill={PIE_COLORS[index % PIE_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value) => [`${formatNumber(value)} units`, "Inventory quantity"]}
                          contentStyle={{
                            border: "1px solid #e2e9e1",
                            borderRadius: 8,
                            fontSize: 12,
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="forecasting-resource-legend">
                    {resourceChartData.map((item, index) => (
                      <div
                        className="forecasting-resource-legend-row"
                        key={item.type || index}
                      >
                        <span className="forecasting-resource-name">
                          <i style={{ background: PIE_COLORS[index % PIE_COLORS.length] }} />
                          {item.type}
                        </span>
                        <strong>{formatNumber(item.quantity)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="forecasting-chart-empty">
                  No resources are linked to upcoming events.
                </div>
              )}

              <p className="forecasting-disclaimer">
                Shows catalog quantities for unique assigned resources, not
                per-event requested quantities.
              </p>
            </section>

            <section className="forecasting-panel">
              <PanelHeading
                icon={CalendarDays}
                title="Forecasted events"
                subtitle={`${forecasts.length} upcoming event${forecasts.length === 1 ? "" : "s"}`}
              />

              {forecasts.length ? (
                <div className="forecasting-event-list">
                  {forecasts.slice(0, 6).map((item, index) => (
                    <article
                      className="forecasting-event-row"
                      key={getEventKey(item, index)}
                    >
                      <div className="forecasting-event-copy">
                        <strong>{item.event_name || "Untitled event"}</strong>
                        <span>
                          {formatDate(item.event_date)} · {item.event_type || "Other"}
                        </span>
                      </div>
                      <span className="forecasting-event-expected">
                        {formatNumber(item.expected_attendance)} expected
                      </span>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="forecasting-chart-empty">
                  No upcoming events were found.
                </div>
              )}
            </section>

            <section className="forecasting-panel">
              <PanelHeading
                icon={Activity}
                title="Data sources"
                subtitle="Collections used for this analysis"
              />

              <div className="forecasting-source-list">
                {dataSources.map((source, index) => (
                  <div
                    className="forecasting-source-row"
                    key={source.name || index}
                  >
                    <span className="forecasting-source-check">
                      <CheckCircle2 size={16} />
                    </span>
                    <span className="forecasting-source-name">{source.name}</span>
                    <span className="forecasting-source-status">{source.status}</span>
                    <small>{formatNumber(source.records)}</small>
                  </div>
                ))}
              </div>

              <div className="forecasting-note">
                <CircleDollarSign size={17} />
                <div>
                  <strong>Budget estimate</strong>
                  <p>{data.budget_source || "Based on saved event budget values."}</p>
                </div>
              </div>

              {data.forecast_method && (
                <div className="forecasting-note">
                  <ClipboardList size={17} />
                  <div>
                    <strong>Method</strong>
                    <p>{data.forecast_method}</p>
                  </div>
                </div>
              )}
            </section>
          </div>

          <section className="forecasting-panel forecasting-detail-panel">
            <PanelHeading
              icon={ClipboardList}
              title="Upcoming event planning details"
              subtitle="Expected attendance is the historical estimate; the planning estimate adds the safety buffer"
            />

            {forecasts.length ? (
              <div className="forecasting-table-wrapper">
                <table className="forecasting-table">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Date</th>
                      <th>Registered</th>
                      <th>Expected</th>
                      <th>Planning estimate</th>
                      <th>Venue</th>
                      <th>Venue status</th>
                      <th>Budget</th>
                    </tr>
                  </thead>
                  <tbody>
                    {forecasts.map((item, index) => (
                      <tr key={getEventKey(item, index)}>
                        <td>
                          <strong>{item.event_name || "Untitled event"}</strong>
                          <small>{item.event_type}</small>
                        </td>
                        <td>{formatDate(item.event_date)}</td>
                        <td>{formatNumber(item.current_registered)}</td>
                        <td>
                          <strong>{formatNumber(item.expected_attendance)}</strong>
                        </td>
                        <td>{formatNumber(item.planning_attendance)}</td>
                        <td>
                          {item.venue_name || "Not assigned"}
                          {toNumber(item.venue_capacity) > 0 && (
                            <small>Capacity: {formatNumber(item.venue_capacity)}</small>
                          )}
                        </td>
                        <td>
                          <span className={`forecasting-status status-${getStatusClass(item.venue_status)}`}>
                            {item.venue_status || "Unknown"}
                          </span>
                        </td>
                        <td>{formatCurrency(item.event_budget)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="forecasting-chart-empty">
                There are no upcoming events to display.
              </div>
            )}
          </section>

          {capacityWarnings > 0 && (
            <div className="forecasting-warning" role="status">
              <AlertTriangle size={19} />
              <div>
                <strong>
                  {capacityWarnings} event{capacityWarnings === 1 ? "" : "s"} may need a larger venue.
                </strong>
                <p>
                  Compare the planning estimate with the assigned venue
                  capacity before confirming the event.
                </p>
              </div>
            </div>
          )}

          <footer className="forecasting-footer-note">
            <span>
              <Activity size={14} /> Generated {formatDateTime(data.generated_at)}
            </span>
            <span>Planning buffer: {data.planning_buffer_percent ?? 15}%</span>
            <span>Baseline statistical estimate, not a trained ML model</span>
          </footer>
        </>
      )}
    </section>
  );
}