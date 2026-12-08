import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { runTestingSuite } from "./api";
import "./SystemTesting.css";

const CATEGORY_ORDER = [
  "Dashboard",
  "Reports",
  "Resource Optimization",
  "Attendance Forecasting",
  "Security",
  "Reliability",
  "Performance",
  "Usability",
];

/* -------------------- Helpers -------------------- */

function formatMs(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value.toFixed(2)} ms`
    : "—";
}

function formatMetrics(metrics) {
  return Object.entries(metrics || {})
    .filter(([, value]) =>
      ["string", "number", "boolean"].includes(typeof value)
    )
    .map(([key, value]) => `${key.replaceAll("_", " ")}: ${value}`)
    .join(" · ");
}

function collectStylesheetText() {
  let text = "";

  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules || [])) {
        text += `${rule.cssText}\n`;
      }
    } catch {
      // A cross-origin stylesheet cannot be inspected by the browser.
    }
  }

  return text;
}

function createCheck(id, title, passed, passMessage, failMessage, metrics = {}) {
  return {
    id,
    category: "Usability",
    title,
    status: passed ? "passed" : "failed",
    message: passed ? passMessage : failMessage,
    metrics,
  };
}

function runBrowserChecks() {
  const started = performance.now();
  const styles = collectStylesheetText();
  const viewport = document.querySelector('meta[name="viewport"]');

  const hasMobileRules = /max-width\s*:\s*(380|650)px/i.test(styles);
  const hasTabletRules = /max-width\s*:\s*1100px/i.test(styles);

  const buttons = Array.from(document.querySelectorAll("button"));
  const unnamedButtons = buttons.filter(
    (button) =>
      !String(button.innerText || "").trim() &&
      !button.getAttribute("aria-label") &&
      !button.getAttribute("title")
  );

  const checks = [
    createCheck(
      "viewport_meta",
      "Responsive viewport configuration",
      Boolean(viewport),
      "Viewport meta tag is present.",
      "Viewport meta tag is missing from index.html."
    ),
    createCheck(
      "responsive_css",
      "Responsive CSS breakpoints",
      hasMobileRules && hasTabletRules,
      "Mobile and tablet responsive breakpoints were found in loaded stylesheets.",
      "Expected mobile and tablet breakpoints were not both found in loaded stylesheets.",
      {
        mobile_breakpoint_found: hasMobileRules,
        tablet_breakpoint_found: hasTabletRules,
        current_viewport_width: window.innerWidth,
      }
    ),
    createCheck(
      "button_accessibility",
      "System Testing page button labels",
      unnamedButtons.length === 0,
      "All buttons on the current page have accessible names.",
      `${unnamedButtons.length} button(s) on the current page have no accessible name.`,
      {
        buttons_checked: buttons.length,
        unnamed_buttons: unnamedButtons.length,
      }
    ),
    createCheck(
      "main_landmark",
      "Main page landmark",
      Boolean(document.querySelector("main")),
      "A main landmark is present on the current page.",
      "The current page does not contain a main landmark."
    ),
  ];

  const duration = Number((performance.now() - started).toFixed(3));

  return checks.map((check) => ({ ...check, duration_ms: duration }));
}

/* -------------------- Component -------------------- */

export default function SystemTesting() {
  const [suite, setSuite] = useState(null);
  const [browserChecks, setBrowserChecks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastRun, setLastRun] = useState(null);

  async function runFullDiagnostics() {
    if (loading) return;

    setLoading(true);
    setError("");
    setSuite(null);
    setBrowserChecks([]);
    setLastRun(null);

    const localChecks = runBrowserChecks();

    try {
      const response = await runTestingSuite();

      if (!response || !Array.isArray(response.results)) {
        throw new Error("The backend returned an unexpected testing result.");
      }

      setSuite(response);
    } catch (err) {
      setError(err?.message || "Unable to run the testing suite.");
    } finally {
      setBrowserChecks(localChecks);
      setLastRun(new Date().toLocaleString("en-IN"));
      setLoading(false);
    }
  }

  const allResults = useMemo(
    () => [...(suite?.results || []), ...browserChecks],
    [suite, browserChecks]
  );

  const backendMissing = !suite && browserChecks.length > 0;

  const passedCount = allResults.filter((item) => item.status === "passed").length;
  const failedCount = allResults.filter((item) => item.status === "failed").length;
  const totalCount = allResults.length;
  const successRate = totalCount
    ? Number(((passedCount / totalCount) * 100).toFixed(1))
    : null;

  const securityResults = allResults.filter(
    (item) => item.category === "Security"
  );

  const performanceData = allResults
    .filter(
      (item) => item.category === "Performance" && item.duration_ms != null
    )
    .map((item, index) => ({
      sample: index + 1,
      name: item.title,
      duration: Number(item.duration_ms) || 0,
    }));

  // Includes any category the backend adds that is not in CATEGORY_ORDER.
  const categories = [
    ...new Set([...CATEGORY_ORDER, ...allResults.map((item) => item.category)]),
  ];

  const groupedResults = categories
    .map((category) => ({
      category,
      results: allResults.filter((item) => item.category === category),
    }))
    .filter((group) => group.results.length > 0);

  function downloadReport() {
    if (!allResults.length) return;

    const lines = [
      "EVENTSPHERE - SYSTEM TESTING",
      `Generated: ${new Date().toLocaleString("en-IN")}`,
      `Backend run ID: ${suite?.run_id || "Not available"}`,
      ...(backendMissing
        ? ["WARNING: Backend tests did not run. Browser checks only."]
        : []),
      "",
      `Total executed: ${totalCount}`,
      `Passed: ${passedCount}`,
      `Failed: ${failedCount}`,
      `Success rate: ${successRate ?? 0}%`,
      "",
      "TEST DETAILS",
      ...allResults.flatMap((item) => [
        "",
        `[${String(item.status).toUpperCase()}] ${item.category} - ${item.title}`,
        item.message,
        `Duration: ${formatMs(item.duration_ms)}`,
        JSON.stringify(item.metrics || {}),
      ]),
      "",
      "LIMITATIONS",
      ...(suite?.limitations || [
        "Only checks shown in this report were executed.",
        "Real-device visual testing and destructive end-to-end workflows require separate controlled testing.",
      ]),
    ];

    const blob = new Blob([lines.join("\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = "EventSphere-Test-Report.txt";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  const stats = [
    {
      label: "Test success rate",
      value: successRate === null ? "—" : `${successRate}%`,
      note: backendMissing
        ? "Browser checks only"
        : `${passedCount} passed · ${failedCount} failed`,
    },
    {
      label: "Tests executed",
      value: totalCount,
      note: `${suite?.results?.length || 0} backend · ${browserChecks.length} browser`,
    },
    {
      label: "Suite duration",
      value: suite ? formatMs(suite.summary?.duration_ms) : "—",
      note: "Backend execution time",
    },
    {
      label: "Security checks",
      value: securityResults.length || "—",
      note: securityResults.length
        ? `${securityResults.filter((item) => item.status === "passed").length} passed`
        : "Authentication and route guards",
    },
  ];

  return (
    <main className="system-testing-page">
      <header className="st-header">
        <div>
          <p className="st-eyebrow">SYSTEM TESTING</p>
          <h2>Testing &amp; Performance</h2>
          <p className="st-subtitle">
            Automated diagnostics for dashboard, reports, optimization,
            forecasting, security, reliability, performance, and usability.
          </p>
        </div>

        <div className="st-header-actions">
          <button
            type="button"
            className="st-secondary-button"
            onClick={downloadReport}
            disabled={!allResults.length}
          >
            Download report
          </button>

          <button
            type="button"
            className="st-primary-button"
            onClick={runFullDiagnostics}
            disabled={loading}
          >
            {loading ? "Running..." : "Run full diagnostics"}
          </button>
        </div>
      </header>

      {error && (
        <div className="st-alert" role="alert">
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

      {/* -------------------- Stats -------------------- */}

      <section className="st-stat-grid">
        {stats.map((stat) => (
          <article className="st-card st-stat" key={stat.label}>
            <span>{stat.label}</span>
            <strong>{stat.value}</strong>
            <small>{stat.note}</small>
          </article>
        ))}
      </section>

      {/* -------------------- Chart and Summary -------------------- */}

      <div className="st-main-grid">
        <article className="st-card">
          <div className="st-card-heading">
            <div>
              <h3>Performance overview</h3>
              <p>Measured execution times from the latest run.</p>
            </div>
            <span className="st-count">
              {performanceData.length} measurements
            </span>
          </div>

          {performanceData.length ? (
            <div className="st-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={performanceData}
                  margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                >
                  <CartesianGrid
                    stroke="#edf1ec"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="sample"
                    tickFormatter={(value) => `#${value}`}
                    tick={{ fontSize: 10, fill: "#7a918b" }}
                    axisLine={{ stroke: "#e2e9e1" }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "#7a918b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    labelFormatter={(value) => `Test ${value}`}
                    formatter={(value, _name, item) => [
                      formatMs(Number(value)),
                      item?.payload?.name || "Duration",
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="duration"
                    stroke="#258773"
                    fill="#eaf5ef"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="st-empty">
              <h3>No measurements yet</h3>
              <p>Run full diagnostics to measure performance.</p>
            </div>
          )}
        </article>

        <article className="st-card">
          <div className="st-card-heading">
            <div>
              <h3>Latest run summary</h3>
              <p>Backend and browser check results.</p>
            </div>
          </div>

          <div className="st-details">
            <p>
              <span>Passed</span>
              <strong>{passedCount}</strong>
            </p>
            <p>
              <span>Failed</span>
              <strong>{failedCount}</strong>
            </p>
            <p>
              <span>Executed</span>
              <strong>{totalCount}</strong>
            </p>
            <p>
              <span>Backend status</span>
              <strong>
                {suite?.status || (backendMissing ? "Did not run" : "Not run")}
              </strong>
            </p>
            <p>
              <span>Last run</span>
              <strong>{lastRun || "—"}</strong>
            </p>
          </div>
        </article>
      </div>

      {/* -------------------- Results -------------------- */}

      <section className="st-results">
        <div className="st-card-heading">
          <div>
            <h3>Complete test results</h3>
            <p>Every row below is an executed check.</p>
          </div>
          <span className="st-count">
            {totalCount ? `${passedCount}/${totalCount} passed` : "Awaiting run"}
          </span>
        </div>

        {!allResults.length ? (
          <div className="st-empty">
            <h3>{loading ? "Running tests..." : "Testing suite is ready"}</h3>
            <p>
              Backend checks and current-page browser checks will appear here.
            </p>
          </div>
        ) : (
          <div className="st-category-grid">
            {groupedResults.map(({ category, results }) => {
              const passed = results.filter(
                (item) => item.status === "passed"
              ).length;
              const allPassed = passed === results.length;

              return (
                <article className="st-card" key={category}>
                  <div className="st-card-heading">
                    <div>
                      <h3>{category}</h3>
                      <p>
                        {passed} of {results.length} passed
                      </p>
                    </div>
                    <span
                      className={`st-status ${allPassed ? "st-passed" : "st-failed"}`}
                    >
                      {allPassed ? "Passed" : "Issues found"}
                    </span>
                  </div>

                  <div className="st-progress-track">
                    <div
                      className="st-progress-fill"
                      style={{ width: `${(passed / results.length) * 100}%` }}
                    />
                  </div>

                  <div className="st-test-list">
                    {results.map((item) => (
                      <div className="st-test-row" key={item.id}>
                        <div className="st-test-info">
                          <strong>{item.title}</strong>
                          <small>{item.message}</small>
                          {formatMetrics(item.metrics) && (
                            <small>{formatMetrics(item.metrics)}</small>
                          )}
                        </div>

                        <div className="st-test-result">
                          <span
                            className={`st-status ${
                              item.status === "passed" ? "st-passed" : "st-failed"
                            }`}
                          >
                            {item.status}
                          </span>
                          <small>{formatMs(item.duration_ms)}</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {suite?.limitations?.length > 0 && (
        <section className="st-note">
          <strong>Checks requiring controlled manual testing</strong>
          <ul>
            {suite.limitations.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}