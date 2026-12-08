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

const PERIOD_OPTIONS = [
  { value: 1, label: "Past 1 month" },
  { value: 3, label: "Past 3 months" },
  { value: 6, label: "Past 6 months" },
  { value: 12, label: "Past 12 months" },
];

const PIE_COLORS = ["#3478f6", "#8b45df", "#f59e36", "#10a987", "#e45d76", "#64748b"];
const numberFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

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
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(datePart)
    ? new Date(`${datePart}T00:00:00`)
    : new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getErrorMessage(error) {
  return error?.response?.data?.detail || error?.message ||
    "Unable to load forecasting data. Check that the Python backend is running.";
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

function StatCard({ icon: Icon, label, value, helper, tone = "blue" }) {
  return (
    <article className={`forecasting-kpi forecasting-kpi-${tone}`}>
      <span className="forecasting-kpi-icon"><Icon size={21} /></span>
      <div className="forecasting-kpi-copy">
        <span className="forecasting-kpi-label">{label}</span>
        <strong>{value}</strong>
        {helper && <small>{helper}</small>}
      </div>
    </article>
  );
}

function PanelHeading({ icon: Icon, title, subtitle, action }) {
  return (
    <div className="forecasting-panel-heading">
      <div className="forecasting-panel-title-wrap">
        <span className="forecasting-panel-icon"><Icon size={19} /></span>
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export default function Forecasting() {
  const [months, setMonths] = useState(6);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const loadForecast = useCallback(async (period = months) => {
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
  }, [months]);

  useEffect(() => {
    loadForecast(months);
    return () => {
      requestId.current += 1;
    };
  }, [months, loadForecast]);

  const forecasts = Array.isArray(data?.forecasts) ? data.forecasts : [];
  const monthlyTrend = Array.isArray(data?.monthly_trend) ? data.monthly_trend : [];
  const resourceDemand = Array.isArray(data?.resource_demand) ? data.resource_demand : [];
  const dataSources = Array.isArray(data?.data_sources) ? data.data_sources : [];
  const insights = data?.insights || {};

  const totalExpected = toNumber(data?.forecasted_attendees);
  const capacityWarnings = toNumber(insights.capacity_warnings);
  const peakMonth = insights.peak_month || "Not enough forecast data";
  const growth = insights.historical_growth_percent;

  const resourceChartData = useMemo(
    () => resourceDemand.filter((item) => toNumber(item.quantity) > 0),
    [resourceDemand]
  );

  const stats = [
    {
      icon: Users,
      label: "Forecasted Attendees",
      value: formatNumber(totalExpected),
      helper: `${forecasts.length} upcoming ${forecasts.length === 1 ? "event" : "events"}`,
      tone: "blue",
    },
    {
      icon: Building2,
      label: "Required Venues",
      value: formatNumber(data?.required_venues),
      helper: `${formatNumber(data?.unassigned_venue_events)} events without an assigned venue`,
      tone: "purple",
    },
    {
      icon: Laptop,
      label: "Assigned Equipment Items",
      value: formatNumber(data?.required_equipment),
      helper: `${formatNumber(data?.available_assigned_resources)} currently marked available`,
      tone: "green",
    },
    {
      icon: CircleDollarSign,
      label: "Planned Event Budget",
      value: formatCurrency(data?.estimated_budget),
      helper: "Sum of upcoming events' saved budgets",
      tone: "orange",
    },
  ];

  return (
    <section className="forecasting-page forecasting-dashboard">
      <header className="forecasting-dashboard-header">
        <div className="forecasting-title-block">
          <span className="forecasting-title-icon"><BarChart3 size={27} /></span>
          <div>
            <p className="forecasting-eyebrow">EVENT OPERATIONS</p>
            <h2>Operational Forecasting</h2>
            <p>Estimate attendance, review resource allocations and prepare budgets for upcoming events.</p>
          </div>
        </div>
        <div className="forecasting-toolbar">
          <label className="forecasting-period-select">
            <CalendarDays size={17} />
            <select
              value={months}
              onChange={(event) => setMonths(Number(event.target.value))}
              aria-label="Historical data period"
              disabled={loading}
            >
              {PERIOD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="forecasting-run-button"
            onClick={() => loadForecast(months)}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading ? "forecasting-spin-icon" : ""} />
            {loading ? "Analyzing..." : "Run Forecast Analysis"}
          </button>
        </div>
      </header>

      {error && (
        <div className="forecasting-alert forecasting-alert-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss error">×</button>
        </div>
      )}

      {loading && !data ? (
        <div className="forecasting-empty" role="status">
          <span className="forecasting-spinner" aria-hidden="true" />
          <p>Loading operational forecasting data...</p>
        </div>
      ) : !data ? (
        <div className="forecasting-empty">
          <h3>Forecast unavailable</h3>
          <p>We couldn't retrieve the forecasting data.</p>
          <button type="button" className="forecasting-primary-button" onClick={() => loadForecast(months)}>Try again</button>
        </div>
      ) : (
        <>
          <div className="forecasting-kpi-grid">
            {stats.map((stat) => <StatCard key={stat.label} {...stat} />)}
          </div>

          {!toNumber(data.historical_event_count) && (
            <div className="forecasting-notice" role="status">
              <AlertTriangle size={18} />
              <div>
                <strong>Historical attendance data is not available yet.</strong>
                <p>Attendance predictions will appear after past events have recorded attendee counts. Upcoming event budgets, venue assignments and linked resources are still summarized below.</p>
              </div>
            </div>
          )}

          <div className="forecasting-primary-grid">
            <section className="forecasting-panel forecasting-attendance-panel">
              <PanelHeading
                icon={BarChart3}
                title="Attendance Forecast"
                subtitle={`Historical attendance and upcoming estimates · next ${data.forecast_horizon_months || 6} months`}
              />
              {monthlyTrend.length ? (
                <div className="forecasting-chart-area">
                  <div className="forecasting-chart-legend">
                    <span><i className="legend-dot legend-historical" /> Historical</span>
                    <span><i className="legend-dot legend-forecast" /> Forecast</span>
                  </div>
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={monthlyTrend} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid stroke="#e9edf5" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="month" tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} />
                      <YAxis tickFormatter={(value) => numberFormatter.format(value)} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} width={55} />
                      <Tooltip formatter={(value, name) => [formatNumber(value), name === "historical_attendance" ? "Historical" : "Forecast"]} labelStyle={{ color: "#172554", fontWeight: 700 }} />
                      <Line type="monotone" dataKey="historical_attendance" name="historical_attendance" stroke="#8b45df" strokeWidth={3} dot={{ r: 4 }} connectNulls={false} />
                      <Line type="monotone" dataKey="forecast_attendance" name="forecast_attendance" stroke="#2387ed" strokeWidth={3} strokeDasharray="7 5" dot={{ r: 4 }} connectNulls={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="forecasting-chart-empty">Monthly attendance data will appear when event records are available.</div>
              )}
              <div className="forecasting-chart-footnote">
                <span>{formatNumber(data.historical_event_count)} historical events</span>
                <span>Average: {formatNumber(data.average_attendance)} attendees/event</span>
              </div>
            </section>

            <section className="forecasting-panel forecasting-insights-panel">
              <PanelHeading icon={Lightbulb} title="Forecast Insights" subtitle="Operational signals from saved records" />
              <div className="forecasting-insight-list">
                <article className="forecasting-insight forecasting-insight-purple">
                  <span className="forecasting-insight-icon"><TrendingUp size={20} /></span>
                  <div>
                    <strong>{growth === null || growth === undefined ? "Growth trend unavailable" : `${growth > 0 ? "+" : ""}${growth}% historical trend`}</strong>
                    <p>{growth === null || growth === undefined ? "More historical months are needed to compare attendance periods." : "Compares average monthly attendance in the recent half of the selected period with the previous half."}</p>
                  </div>
                </article>
                <article className="forecasting-insight forecasting-insight-blue">
                  <span className="forecasting-insight-icon"><CalendarDays size={20} /></span>
                  <div>
                    <strong>{peakMonth === "Not enough forecast data" ? peakMonth : `Peak forecast: ${peakMonth}`}</strong>
                    <p>Month with the highest projected attendance among the current month and next six months.</p>
                  </div>
                </article>
                <article className={`forecasting-insight ${capacityWarnings ? "forecasting-insight-orange" : "forecasting-insight-green"}`}>
                  <span className="forecasting-insight-icon">{capacityWarnings ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />}</span>
                  <div>
                    <strong>{capacityWarnings ? `${capacityWarnings} venue capacity warning${capacityWarnings === 1 ? "" : "s"}` : "No calculated venue capacity warnings"}</strong>
                    <p>{capacityWarnings ? "Review events whose planning estimate exceeds the assigned venue capacity." : "No assigned venue currently has a calculated capacity shortfall."}</p>
                  </div>
                </article>
                <article className={`forecasting-insight ${insights.resource_readiness === "All assigned items available" ? "forecasting-insight-green" : "forecasting-insight-orange"}`}>
                  <span className="forecasting-insight-icon"><Package size={20} /></span>
                  <div>
                    <strong>{insights.resource_readiness || "Resource status unavailable"}</strong>
                    <p>Based on availability status of unique resources linked to upcoming events.</p>
                  </div>
                </article>
              </div>
            </section>
          </div>

          <div className="forecasting-secondary-grid">
            <section className="forecasting-panel forecasting-resource-panel">
              <PanelHeading icon={Package} title="Resource Allocation" subtitle="Unique inventory items linked to upcoming events" />
              {resourceChartData.length ? (
                <div className="forecasting-resource-content">
                  <div className="forecasting-pie-wrap">
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie data={resourceChartData} dataKey="quantity" nameKey="type" cx="50%" cy="50%" innerRadius={48} outerRadius={82} paddingAngle={2}>
                          {resourceChartData.map((entry, index) => <Cell key={entry.type} fill={PIE_COLORS[index % PIE_COLORS.length]} />)}
                        </Pie>
                        <Tooltip formatter={(value) => [`${formatNumber(value)} units`, "Inventory quantity"]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="forecasting-resource-legend">
                    {resourceChartData.map((item, index) => (
                      <div className="forecasting-resource-legend-row" key={item.type}>
                        <span className="forecasting-resource-name"><i style={{ background: PIE_COLORS[index % PIE_COLORS.length] }} />{item.type}</span>
                        <strong>{formatNumber(item.quantity)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="forecasting-chart-empty">No resources are linked to upcoming events.</div>
              )}
              <p className="forecasting-disclaimer">This chart summarizes catalog quantities for unique assigned resource items; it does not represent per-event requested quantities.</p>
            </section>

            <section className="forecasting-panel forecasting-events-panel">
              <PanelHeading
                icon={CalendarDays}
                title="Forecasted Events"
                subtitle={`${forecasts.length} upcoming event${forecasts.length === 1 ? "" : "s"}`}
              />
              {forecasts.length ? (
                <div className="forecasting-event-list">
                  {forecasts.slice(0, 6).map((item, index) => (
                    <article className="forecasting-event-row" key={getEventKey(item, index)}>
                      <span className={`forecasting-event-avatar forecasting-event-avatar-${index % 4}`}><CalendarDays size={19} /></span>
                      <div className="forecasting-event-copy">
                        <strong>{item.event_name || "Untitled event"}</strong>
                        <span>{formatDate(item.event_date)} · {item.event_type || "Other"}</span>
                      </div>
                      <span className="forecasting-event-expected">{formatNumber(item.expected_attendance)} expected</span>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="forecasting-chart-empty">No upcoming events were found.</div>
              )}
            </section>

            <section className="forecasting-panel forecasting-sources-panel">
              <PanelHeading icon={Activity} title="Data Sources" subtitle="Collections used for this analysis" />
              <div className="forecasting-source-list">
                {dataSources.map((source) => (
                  <div className="forecasting-source-row" key={source.name}>
                    <span className="forecasting-source-check"><CheckCircle2 size={17} /></span>
                    <span className="forecasting-source-name">{source.name}</span>
                    <span className="forecasting-source-status">{source.status}</span>
                    <small>{formatNumber(source.records)}</small>
                  </div>
                ))}
              </div>
              <div className="forecasting-budget-note">
                <CircleDollarSign size={18} />
                <div><strong>Budget estimate</strong><p>{data.budget_source || "Based on saved event budget values."}</p></div>
              </div>
              <div className="forecasting-method-note">
                <ClipboardList size={17} />
                <span>{data.forecast_method}</span>
              </div>
            </section>
          </div>

          <section className="forecasting-panel forecasting-detail-panel">
            <PanelHeading icon={ClipboardList} title="Upcoming Event Planning Details" subtitle="Expected attendance includes the historical estimate; planning attendance adds the configured safety buffer" />
            {forecasts.length ? (
              <div className="forecasting-table-wrapper">
                <table className="forecasting-table">
                  <thead>
                    <tr>
                      <th>Event</th><th>Date</th><th>Registered</th><th>Expected</th><th>Planning estimate</th><th>Venue</th><th>Venue status</th><th>Budget</th>
                    </tr>
                  </thead>
                  <tbody>
                    {forecasts.map((item, index) => (
                      <tr key={getEventKey(item, index)}>
                        <td><strong>{item.event_name}</strong><small>{item.event_type}</small></td>
                        <td>{formatDate(item.event_date)}</td>
                        <td>{formatNumber(item.current_registered)}</td>
                        <td><strong>{formatNumber(item.expected_attendance)}</strong></td>
                        <td>{formatNumber(item.planning_attendance)}</td>
                        <td>{item.venue_name || "Not assigned"}{toNumber(item.venue_capacity) > 0 && <small>Capacity: {formatNumber(item.venue_capacity)}</small>}</td>
                        <td><span className={`forecasting-status status-${getStatusClass(item.venue_status)}`}>{item.venue_status}</span></td>
                        <td>{formatCurrency(item.event_budget)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="forecasting-chart-empty">There are no upcoming events to display.</div>
            )}
          </section>

          {capacityWarnings > 0 && (
            <div className="forecasting-warning" role="status">
              <AlertTriangle size={20} />
              <div><strong>{capacityWarnings} event{capacityWarnings === 1 ? "" : "s"} may need a larger venue.</strong><p>Compare the planning estimate with the assigned venue capacity before confirming the event.</p></div>
            </div>
          )}

          <footer className="forecasting-footer-note">
            <span><Activity size={15} /> Generated {data.generated_at ? new Date(data.generated_at).toLocaleString("en-IN") : "just now"}</span>
            <span>Planning buffer: {data.planning_buffer_percent ?? 15}%</span>
            <span>Baseline statistical estimate · not a trained ML model</span>
          </footer>
        </>
      )}
    </section>
  );
}
