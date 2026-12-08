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
  "Database",
  "Dashboard",
  "Reports",
  "Resource Optimization",
  "Attendance Forecasting",
  "API Reliability",
  "Security",
  "Data Reliability",
  "Performance",
  "Usability",
];

const STATUS_LABELS = {
  passed: "Passed",
  failed: "Failed",
  warning: "Warning",
  skipped: "Skipped",
};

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
  let cssText = "";

  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules || [])) {
        cssText += `${rule.cssText}\n`;
      }
    } catch {
      // Cross-origin stylesheets cannot be inspected by the browser.
    }
  }

  return cssText;
}

function createBrowserCheck(id, title, passed, passMessage, failMessage, metrics = {}) {
  return {
    id,
    category: "Usability",
    title,
    status: passed ? "passed" : "failed",
    message: passed ? passMessage : failMessage,
    metrics,
    duration_ms: 0,
    source: "browser",
  };
}

function runBrowserChecks() {
  const started = performance.now();
  const styles = collectStylesheetText();
  const viewport = document.querySelector('meta[name="viewport"]');
  const mobileRules = /max-width\s*:\s*(380|480|650|768)px/i.test(styles);
  const tabletRules = /max-width\s*:\s*(900|1024|1100)px/i.test(styles);
  const buttons = Array.from(document.querySelectorAll("button"));
  const unnamedButtons = buttons.filter((button) => {
    const text = String(button.innerText || "").trim();
    const aria = button.getAttribute("aria-label");
    const title = button.getAttribute("title");
    return !text && !aria && !title;
  });
  const mainLandmark = Boolean(document.querySelector("main"));
  const checks = [
    createBrowserCheck(
      "viewport_meta",
      "Responsive viewport configuration",
      Boolean(viewport),
      "Viewport meta tag is present.",
      "Viewport meta tag is missing from the document."
    ),
    createBrowserCheck(
      "responsive_css",
      "Responsive CSS breakpoint declarations",
      mobileRules && tabletRules,
      "Mobile and tablet breakpoint declarations were found in readable stylesheets.",
      "Mobile or tablet breakpoint declarations were not found. Cross-origin stylesheets may not be inspectable.",
      {
        mobile_breakpoint_found: mobileRules,
        tablet_breakpoint_found: tabletRules,
        viewport_width: window.innerWidth,
        limitation: "CSS declaration inspection does not prove visual correctness at each viewport.",
      }
    ),
    createBrowserCheck(
      "button_accessibility",
      "Accessible names for current-page buttons",
      unnamedButtons.length === 0,
      "All buttons on the current page have visible text or an accessible label.",
      `${unnamedButtons.length} current-page button(s) have no detected accessible name.`,
      { buttons_checked: buttons.length, unnamed_buttons: unnamedButtons.length }
    ),
    createBrowserCheck(
      "main_landmark",
      "Main content landmark",
      mainLandmark,
      "A main landmark exists on the current page.",
      "No main landmark was found on the current page."
    ),
  ];

  const duration = Number((performance.now() - started).toFixed(3));
  return checks.map((check) => ({ ...check, duration_ms: duration }));
}

function statusClass(status) {
  return `st-status st-${status || "warning"}`;
}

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

    try {
      const localChecks = runBrowserChecks();
      setBrowserChecks(localChecks);

      const response = await runTestingSuite();
      if (!response || !Array.isArray(response.results)) {
        throw new Error("The backend returned an unexpected testing result.");
      }
      setSuite(response);
    } catch (err) {
      setError(err?.message || "Unable to run the testing suite.");
    } finally {
      setLastRun(new Date().toLocaleString("en-IN"));
      setLoading(false);
    }
  }

  const allResults = useMemo(
    () => [...(suite?.results || []), ...browserChecks],
    [suite, browserChecks]
  );

  const counts = useMemo(() => {
    const summary = { passed: 0, failed: 0, warning: 0, skipped: 0 };
    allResults.forEach((item) => {
      if (Object.prototype.hasOwnProperty.call(summary, item.status)) {
        summary[item.status] += 1;
      } else {
        summary.warning += 1;
      }
    });
    return summary;
  }, [allResults]);

  const totalCount = allResults.length;
  const completedCount = counts.passed + counts.failed;
  const successRate = completedCount
    ? Number(((counts.passed / completedCount) * 100).toFixed(1))
    : null;

  const performanceData = allResults
    .filter((item) => item.category === "Performance" && Number.isFinite(Number(item.duration_ms)))
    .map((item, index) => ({
      sample: index + 1,
      name: item.title,
      duration: Number(item.duration_ms) || 0,
    }));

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
      "EVENTSPHERE - SYSTEM TESTING REPORT",
      `Generated: ${new Date().toLocaleString("en-IN")}`,
      `Backend run ID: ${suite?.run_id || "Not available"}`,
      `Overall backend status: ${suite?.status || "Backend did not complete"}`,
      "",
      `Total displayed checks: ${totalCount}`,
      `Passed: ${counts.passed}`,
      `Failed: ${counts.failed}`,
      `Warnings: ${counts.warning}`,
      `Skipped: ${counts.skipped}`,
      `Pass rate among pass/fail checks: ${successRate ?? "N/A"}%`,
      "",
      "TEST DETAILS",
      ...allResults.flatMap((item) => [
        "",
        `[${String(item.status).toUpperCase()}] ${item.category} - ${item.title}`,
        item.message,
        `Duration: ${formatMs(item.duration_ms)}`,
        `Metrics: ${JSON.stringify(item.metrics || {})}`,
      ]),
      "",
      "LIMITATIONS",
      ...(suite?.limitations || [
        "Browser checks only cover the currently rendered page.",
        "Backend suite did not return limitations because it did not complete.",
      ]),
    ];

    const blob = new Blob([lines.join("\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "EventSphere-System-Testing-Report.txt";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  const stats = [
    {
      label: "Pass rate",
      value: successRate === null ? "—" : `${successRate}%`,
      note: `${counts.passed} passed · ${counts.failed} failed`,
    },
    {
      label: "Checks displayed",
      value: totalCount,
      note: `${suite?.results?.length || 0} backend · ${browserChecks.length} browser`,
    },
    {
      label: "Warnings / skipped",
      value: counts.warning + counts.skipped,
      note: `${counts.warning} warnings · ${counts.skipped} skipped`,
    },
    {
      label: "Suite duration",
      value: suite ? formatMs(suite.summary?.duration_ms) : "—",
      note: "Backend diagnostic execution",
    },
  ];

  return (
    <main className="system-testing-page">
      <header className="st-header">
        <div>
          <p className="st-eyebrow">SYSTEM TESTING</p>
          <h2>Testing &amp; Performance</h2>
          <p className="st-subtitle">
            Read-only diagnostics for database, application modules, API
            configuration, security readiness, data quality and performance.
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

      <section className="st-stat-grid" aria-label="Testing summary">
        {stats.map((stat) => (
          <article className="st-card st-stat" key={stat.label}>
            <span>{stat.label}</span>
            <strong>{stat.value}</strong>
            <small>{stat.note}</small>
          </article>
        ))}
      </section>

      <div className="st-main-grid">
        <article className="st-card">
          <div className="st-card-heading">
            <div>
              <h3>Performance measurements</h3>
              <p>Durations of executed performance checks.</p>
            </div>
            <span className="st-count">{performanceData.length} measurements</span>
          </div>

          {performanceData.length ? (
            <div className="st-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={performanceData}
                  margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                >
                  <CartesianGrid stroke="#edf1ec" strokeDasharray="3 3" vertical={false} />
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
                    labelFormatter={(value) => `Check ${value}`}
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
              <p>Run diagnostics to collect execution measurements.</p>
            </div>
          )}
        </article>

        <article className="st-card">
          <div className="st-card-heading">
            <div>
              <h3>Latest run summary</h3>
              <p>Backend and current-page browser checks.</p>
            </div>
            {suite?.status && (
              <span className={statusClass(suite.status)}>
                {STATUS_LABELS[suite.status] || suite.status}
              </span>
            )}
          </div>

          <div className="st-details">
            <p><span>Passed</span><strong>{counts.passed}</strong></p>
            <p><span>Failed</span><strong>{counts.failed}</strong></p>
            <p><span>Warnings</span><strong>{counts.warning}</strong></p>
            <p><span>Skipped</span><strong>{counts.skipped}</strong></p>
            <p><span>Last run</span><strong>{lastRun || "—"}</strong></p>
            <p><span>Run ID</span><strong>{suite?.run_id || "—"}</strong></p>
          </div>
        </article>
      </div>

      <section className="st-results">
        <div className="st-card-heading">
          <div>
            <h3>Complete test results</h3>
            <p>Warnings and skipped checks are not counted as passed.</p>
          </div>
          <span className="st-count">
            {totalCount ? `${counts.passed} passed / ${totalCount} shown` : "Awaiting run"}
          </span>
        </div>

        {!allResults.length ? (
          <div className="st-empty">
            <h3>{loading ? "Running tests..." : "Testing suite is ready"}</h3>
            <p>Run diagnostics to see the results of backend and browser checks.</p>
          </div>
        ) : (
          <div className="st-category-grid">
            {groupedResults.map(({ category, results }) => {
              const categoryCounts = {
                passed: results.filter((item) => item.status === "passed").length,
                failed: results.filter((item) => item.status === "failed").length,
                warning: results.filter((item) => item.status === "warning").length,
                skipped: results.filter((item) => item.status === "skipped").length,
              };
              const passPercent = results.length
                ? (categoryCounts.passed / results.length) * 100
                : 0;

              return (
                <article className="st-card" key={category}>
                  <div className="st-card-heading">
                    <div>
                      <h3>{category}</h3>
                      <p>
                        {categoryCounts.passed} passed · {categoryCounts.failed} failed
                        {categoryCounts.warning ? ` · ${categoryCounts.warning} warning` : ""}
                        {categoryCounts.skipped ? ` · ${categoryCounts.skipped} skipped` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="st-progress-track">
                    <div className="st-progress-fill" style={{ width: `${passPercent}%` }} />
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
                          <span className={statusClass(item.status)}>
                            {STATUS_LABELS[item.status] || item.status}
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
          <strong>Testing scope and limitations</strong>
          <ul>
            {suite.limitations.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        </section>
      )}
    </main>
  );
}
