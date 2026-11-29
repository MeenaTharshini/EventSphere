import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Download,
  Play,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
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

function formatMs(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value.toFixed(2)} ms`
    : "—";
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

function runBrowserChecks() {
  const checks = [];
  const styles = collectStylesheetText();
  const viewport = document.querySelector('meta[name="viewport"]');

  const hasMobileRules = /max-width\s*:\s*(380|650)px/i.test(styles);
  const hasTabletRules = /max-width\s*:\s*1100px/i.test(styles);

  checks.push({
    id: "viewport_meta",
    category: "Usability",
    title: "Responsive viewport configuration",
    status: viewport ? "passed" : "failed",
    message: viewport
      ? "Viewport meta tag is present."
      : "Viewport meta tag is missing from index.html.",
    duration_ms: 0,
    metrics: {},
  });

  checks.push({
    id: "responsive_css",
    category: "Usability",
    title: "Responsive CSS breakpoints",
    status: hasMobileRules && hasTabletRules ? "passed" : "failed",
    message:
      hasMobileRules && hasTabletRules
        ? "Mobile and tablet responsive breakpoints were found in loaded stylesheets."
        : "Expected mobile and tablet breakpoints were not both found in loaded stylesheets.",
    duration_ms: 0,
    metrics: {
      mobile_breakpoint_found: hasMobileRules,
      tablet_breakpoint_found: hasTabletRules,
      current_viewport_width: window.innerWidth,
    },
  });

  const unnamedButtons = Array.from(document.querySelectorAll("button")).filter(
    (button) =>
      !String(button.innerText || "").trim() &&
      !button.getAttribute("aria-label") &&
      !button.getAttribute("title")
  );

  checks.push({
    id: "button_accessibility",
    category: "Usability",
    title: "System Testing page button labels",
    status: unnamedButtons.length === 0 ? "passed" : "failed",
    message:
      unnamedButtons.length === 0
        ? "All buttons on the current System Testing page have accessible names."
        : `${unnamedButtons.length} button(s) on the current page have no accessible name.`,
    duration_ms: 0,
    metrics: {
      buttons_checked: document.querySelectorAll("button").length,
      unnamed_buttons: unnamedButtons.length,
    },
  });

  const main = document.querySelector("main");
  checks.push({
    id: "main_landmark",
    category: "Usability",
    title: "Main page landmark",
    status: main ? "passed" : "failed",
    message: main
      ? "A main landmark is present on the current page."
      : "The current page does not contain a main landmark.",
    duration_ms: 0,
    metrics: {},
  });

  return checks;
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

    const browserStarted = performance.now();
    const localChecks = runBrowserChecks().map((item) => ({
      ...item,
      duration_ms: Number((performance.now() - browserStarted).toFixed(3)),
    }));

    try {
      const response = await runTestingSuite();
      if (!response || !Array.isArray(response.results)) {
        throw new Error("The backend returned an unexpected testing result.");
      }

      setSuite(response);
      setBrowserChecks(localChecks);
      setLastRun(new Date().toLocaleString());
    } catch (err) {
      setBrowserChecks(localChecks);
      setError(err?.message || "Unable to run the testing suite.");
    } finally {
      setLoading(false);
    }
  }

  const allResults = useMemo(
    () => [...(suite?.results || []), ...browserChecks],
    [suite, browserChecks]
  );

  const summary = useMemo(() => {
    const passed = allResults.filter((item) => item.status === "passed").length;
    const failed = allResults.filter((item) => item.status === "failed").length;
    const total = allResults.length;
    return {
      total,
      passed,
      failed,
      rate: total ? Number(((passed / total) * 100).toFixed(1)) : null,
    };
  }, [allResults]);

  const performanceData = useMemo(() => {
    return allResults
      .filter((item) => item.category === "Performance" && item.duration_ms != null)
      .map((item, index) => ({
        sample: index + 1,
        name: item.title,
        duration: Number(item.duration_ms) || 0,
      }));
  }, [allResults]);

  function downloadReport() {
    if (!allResults.length) return;

    const lines = [
      "EVENTSPHERE - MILESTONE 4 DAY 5 AUTOMATED TEST REPORT",
      `Generated: ${new Date().toLocaleString()}`,
      `Backend run ID: ${suite?.run_id || "Not available"}`,
      "",
      `Total executed: ${summary.total}`,
      `Passed: ${summary.passed}`,
      `Failed: ${summary.failed}`,
      `Success rate: ${summary.rate ?? 0}%`,
      "",
      "TEST DETAILS",
      ...allResults.flatMap((item) => [
        "",
        `[${item.status.toUpperCase()}] ${item.category} - ${item.title}`,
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
    anchor.download = "EventSphere-Milestone-4-Day-5-Test-Report.txt";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  const groupedResults = CATEGORY_ORDER.map((category) => ({
    category,
    results: allResults.filter((item) => item.category === category),
  })).filter((group) => group.results.length > 0);

  return (
    <main className="system-testing-page">
      <header className="st-header">
        <div className="st-header-left">
          <div className="st-header-icon">
            <ShieldCheck size={30} />
          </div>
          <div>
            <span className="st-eyebrow">MILESTONE 4 · DAY 5</span>
            <h1>Testing &amp; Performance</h1>
            <p>
              Automated diagnostics for dashboard, reports, optimization,
              forecasting, security, reliability, performance and usability.
            </p>
          </div>
        </div>

        <div className="st-header-actions">
          <button
            type="button"
            className="st-secondary-button"
            onClick={downloadReport}
            disabled={!allResults.length}
          >
            <Download size={16} />
            Download Report
          </button>
          <button
            type="button"
            className="st-primary-button"
            onClick={runFullDiagnostics}
            disabled={loading}
          >
            {loading ? <RefreshCw size={16} className="st-spinning" /> : <Play size={16} />}
            {loading ? "Running Complete Suite..." : "Run Full Diagnostics"}
          </button>
        </div>
      </header>

      {error && (
        <div className="st-error-banner" role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      <section className="st-summary-grid">
        <article className="st-summary-card st-green">
          <div className="st-summary-icon"><CheckCircle2 size={24} /></div>
          <div>
            <span>Test Success Rate</span>
            <strong>{summary.rate === null ? "—" : `${summary.rate}%`}</strong>
            <small>{summary.passed} passed · {summary.failed} failed</small>
          </div>
        </article>

        <article className="st-summary-card st-purple">
          <div className="st-summary-icon"><Activity size={24} /></div>
          <div>
            <span>Tests Executed</span>
            <strong>{summary.total}</strong>
            <small>{suite?.summary?.total || 0} backend · {browserChecks.length} browser</small>
          </div>
        </article>

        <article className="st-summary-card st-blue">
          <div className="st-summary-icon"><Clock3 size={24} /></div>
          <div>
            <span>Suite Duration</span>
            <strong>{suite ? formatMs(suite.summary?.duration_ms) : "—"}</strong>
            <small>Backend execution time</small>
          </div>
        </article>

        <article className="st-summary-card st-orange">
          <div className="st-summary-icon"><ShieldCheck size={24} /></div>
          <div>
            <span>Security Checks</span>
            <strong>
              {allResults.filter((item) => item.category === "Security").length || "—"}
            </strong>
            <small>Authentication configuration and route guards</small>
          </div>
        </article>
      </section>

      <section className="st-main-grid">
        <article className="st-panel st-performance-panel">
          <div className="st-panel-heading">
            <div>
              <h2><Activity size={19} /> Performance Overview</h2>
              <p>Measured execution times from the latest completed run.</p>
            </div>
            <span className="st-live-label">Actual run data</span>
          </div>

          {performanceData.length ? (
            <div className="st-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={performanceData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="sample" tickFormatter={(value) => `#${value}`} />
                  <YAxis />
                  <Tooltip
                    labelFormatter={(value) => `Test ${value}`}
                    formatter={(value, _name, item) => [
                      `${Number(value).toFixed(2)} ms`,
                      item?.payload?.name || "Duration",
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="duration"
                    stroke="#7047eb"
                    fill="#e9e2ff"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="st-empty-chart">
              <Activity size={34} />
              <strong>No test measurements yet</strong>
              <p>Click Run Full Diagnostics to execute the complete automated suite.</p>
            </div>
          )}
          <div className="st-chart-footer">
            <span><span className="st-legend-dot" /> Test execution duration</span>
            <span>{performanceData.length} measurements</span>
          </div>
        </article>

        <article className="st-panel st-diagnostics-panel">
          <div className="st-panel-heading">
            <div>
              <h2><ShieldCheck size={19} /> Latest Run Summary</h2>
              <p>Results returned by the backend and browser checks.</p>
            </div>
          </div>
          <div className="st-diagnostic-list">
            {[
              ["Passed", summary.passed, CheckCircle2, "st-green-icon"],
              ["Failed", summary.failed, XCircle, "st-red-icon"],
              ["Executed", summary.total, Activity, ""],
            ].map(([label, value, Icon, className]) => (
              <div className="st-diagnostic-row" key={label}>
                <div className="st-diagnostic-icon"><Icon size={18} /></div>
                <div className="st-diagnostic-info">
                  <strong>{label}</strong>
                  <small>{label === "Executed" ? "Automated checks completed" : "Current run result count"}</small>
                </div>
                <strong className={className}>{value}</strong>
              </div>
            ))}
          </div>
          <div className="st-diagnostic-footer">
            {suite
              ? `Backend status: ${suite.status}`
              : "No completed diagnostics in this session."}
          </div>
          {lastRun && <div className="st-last-run">Last run: {lastRun}</div>}
        </article>
      </section>

      <section className="st-panel st-categories-panel">
        <div className="st-panel-heading">
          <div>
            <h2><CheckCircle2 size={19} /> Complete Test Results</h2>
            <p>
              Every row below is an executed check. A category with no result has not been
              represented as passed.
            </p>
          </div>
          <span className="st-category-progress">
            {summary.total ? `${summary.passed}/${summary.total} passed` : "Awaiting run"}
          </span>
        </div>

        {!allResults.length ? (
          <div className="st-empty-chart">
            <ShieldCheck size={34} />
            <strong>Testing suite is ready</strong>
            <p>Press Run Full Diagnostics. Backend checks and current-page browser checks will run and the statistics will update here.</p>
          </div>
        ) : (
          <div className="st-category-list">
            {groupedResults.map(({ category, results }) => {
              const passed = results.filter((item) => item.status === "passed").length;
              const failed = results.length - passed;
              return (
                <article className="st-category-card" key={category}>
                  <div className="st-category-top">
                    <div className="st-category-title">
                      <div className="st-category-icon"><Activity size={20} /></div>
                      <div>
                        <h3>{category}</h3>
                        <p>{results.length} checks executed · {passed} passed · {failed} failed</p>
                      </div>
                    </div>
                    <span className={`st-status ${failed ? "st-failed" : "st-passed"}`}>
                      {failed ? "Issues Found" : "Passed"}
                    </span>
                  </div>
                  <div className="st-progress-track">
                    <div
                      className="st-progress-fill"
                      style={{ width: `${(passed / results.length) * 100}%` }}
                    />
                  </div>
                  <div className="st-manual-test-list">
                    {results.map((item) => (
                      <div className="st-manual-test-row st-automated-result" key={item.id}>
                        <div className="st-manual-test-name">
                          {item.status === "passed"
                            ? <CheckCircle2 size={16} className="st-green-icon" />
                            : <XCircle size={16} className="st-red-icon" />}
                          <div>
                            <strong>{item.title}</strong>
                            <small>{item.message}</small>
                            {item.metrics && Object.keys(item.metrics).length > 0 && (
                              <small className="st-metrics-line">
                                {Object.entries(item.metrics)
                                  .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value))
                                  .map(([key, value]) => `${key.replaceAll("_", " ")}: ${value}`)
                                  .join(" · ")}
                              </small>
                            )}
                          </div>
                        </div>
                        <div className="st-manual-actions">
                          <span className={`st-status ${item.status === "passed" ? "st-passed" : "st-failed"}`}>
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
        <section className="st-panel st-limitations-panel">
          <div className="st-panel-heading">
            <div>
              <h2><AlertTriangle size={19} /> Checks Requiring Controlled Manual Testing</h2>
              <p>These are intentionally not reported as automated passes.</p>
            </div>
          </div>
          <ul>
            {suite.limitations.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        </section>
      )}
    </main>
  );
}