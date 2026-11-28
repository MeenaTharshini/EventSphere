
import { useEffect, useState } from "react";
import {
  Activity,
  CalendarDays,
  Users,
  TrendingUp,
  AlertTriangle,
  RefreshCw,
  ChartColumn,
} from "lucide-react";

import { getAttendanceForecast } from "./api";
import "./Forecasting.css";

const formatNumber = (value) =>
  Number(value || 0).toLocaleString("en-IN");

function Forecasting() {
  const [months, setMonths] = useState(6);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadForecast = async (period = months) => {
    try {
      setLoading(true);
      setError("");

      const response = await getAttendanceForecast(period);

      setData(response);
    } catch (err) {
      setError(
        err?.message || "Failed to load attendance forecast."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadForecast(months);
  }, [months]);

  const forecasts = data?.forecasts || [];

  const totalExpected = forecasts.reduce(
    (sum, item) => sum + Number(item.expected_attendance || 0),
    0
  );

  const capacityWarnings = forecasts.filter(
    (item) =>
      item.venue_status === "Capacity may be insufficient"
  ).length;

  return (
    <div className="forecasting-page">
      <div className="forecasting-header">
        <div>
          <h1>Attendance Forecasting</h1>
          <p>
            Analyze historical attendance and estimate future
            event requirements.
          </p>
        </div>

        <div className="forecasting-actions">
          <select
            value={months}
            onChange={(event) =>
              setMonths(Number(event.target.value))
            }
            aria-label="Historical period"
          >
            <option value={1}>Past 1 month</option>
            <option value={3}>Past 3 months</option>
            <option value={6}>Past 6 months</option>
            <option value={12}>Past 12 months</option>
          </select>

          <button
            type="button"
            className="forecast-refresh"
            onClick={() => loadForecast(months)}
            disabled={loading}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="forecast-error">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="forecast-loading">
          <RefreshCw size={22} className="forecast-spinner" />
          <p>Loading forecasting data...</p>
        </div>
      ) : (
        <>
          <div className="forecast-stats">
            <div className="forecast-stat-card">
              <div className="forecast-stat-icon">
                <CalendarDays size={21} />
              </div>
              <div>
                <span>Historical Events</span>
                <h2>
                  {formatNumber(data?.historical_event_count)}
                </h2>
              </div>
            </div>

            <div className="forecast-stat-card">
              <div className="forecast-stat-icon">
                <Users size={21} />
              </div>
              <div>
                <span>Historical Attendance</span>
                <h2>
                  {formatNumber(data?.historical_attendance)}
                </h2>
              </div>
            </div>

            <div className="forecast-stat-card">
              <div className="forecast-stat-icon">
                <TrendingUp size={21} />
              </div>
              <div>
                <span>Average Attendance</span>
                <h2>
                  {formatNumber(data?.average_attendance)}
                </h2>
              </div>
            </div>

            <div className="forecast-stat-card">
              <div className="forecast-stat-icon">
                <Activity size={21} />
              </div>
              <div>
                <span>Upcoming Expected Attendees</span>
                <h2>{formatNumber(totalExpected)}</h2>
              </div>
            </div>
          </div>

          <div className="forecast-section">
            <div className="forecast-section-heading">
              <div>
                <h2>Upcoming Event Forecasts</h2>
                <p>
                  Estimates based on historical attendance
                  for similar event categories.
                </p>
              </div>

              <span className="forecast-count">
                {forecasts.length} events
              </span>
            </div>

            {data?.historical_event_count === 0 ? (
              <div className="forecast-empty">
                <ChartColumn size={32} />
                <h3>Not enough historical data</h3>
                <p>
                  Complete past events and maintain their
                  attendee counts to generate forecasts.
                </p>
              </div>
            ) : forecasts.length === 0 ? (
              <div className="forecast-empty">
                <CalendarDays size={32} />
                <h3>No upcoming events</h3>
                <p>
                  Upcoming events will appear here when
                  they are available.
                </p>
              </div>
            ) : (
              <div className="forecast-table-wrapper">
                <table className="forecast-table">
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
                    {forecasts.map((item) => (
                      <tr key={item.event_id}>
                        <td>
                          <strong>{item.event_name}</strong>
                          <small>{item.event_type}</small>
                        </td>

                        <td>{item.event_date}</td>

                        <td>
                          {formatNumber(item.current_registered)}
                        </td>

                        <td>
                          <strong>
                            {formatNumber(item.expected_attendance)}
                          </strong>
                        </td>

                        <td>
                          {formatNumber(item.planning_attendance)}
                        </td>

                        <td>{item.venue_name}</td>

                        <td>
                          <span
                            className={
                              item.venue_status ===
                              "Capacity may be insufficient"
                                ? "forecast-status warning"
                                : item.venue_status ===
                                  "Capacity sufficient"
                                ? "forecast-status good"
                                : "forecast-status neutral"
                            }
                          >
                            {item.venue_status}
                          </span>

                          {item.venue_capacity > 0 && (
                            <small>
                              Capacity:{" "}
                              {formatNumber(item.venue_capacity)}
                            </small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {capacityWarnings > 0 && (
            <div className="forecast-warning">
              <AlertTriangle size={20} />
              <div>
                <strong>
                  {capacityWarnings} event
                  {capacityWarnings > 1 ? "s" : ""} may need
                  a larger venue
                </strong>
                <p>
                  Review the planning estimate and venue
                  capacity before confirming the event.
                </p>
              </div>
            </div>
          )}

          <div className="forecast-method">
            <strong>Forecast method</strong>
            <p>
              {data?.forecast_method ||
                "Historical attendance average"}
            </p>
            <p>
              Planning estimates include a 15% buffer to
              help prepare venue and resource capacity.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

export default Forecasting;
