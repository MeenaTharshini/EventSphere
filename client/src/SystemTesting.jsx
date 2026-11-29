
import { useMemo, useState } from "react";

import {
  Activity,
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock3,
  Database,
  Download,
  FileText,
  Gauge,
  LockKeyhole,
  Play,
  RefreshCw,
  Server,
  ShieldCheck,
  Smartphone,
  Users,
  XCircle,
} from "lucide-react";

import {
  getTestingHealth,
  runDatabaseTest,
  runPerformanceTest,
} from "./api";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import "./SystemTesting.css";

// ------------------------------------------------------
// BACKEND DIAGNOSTIC TESTS
// ------------------------------------------------------

const DIAGNOSTIC_TESTS = [
  {
    id: "health",
    title: "Backend API Health",
    description: "Checks whether the EventSphere testing API is reachable.",
    icon: Server,
    run: getTestingHealth,
  },
  {
    id: "database",
    title: "MongoDB Connectivity",
    description: "Checks MongoDB database connectivity.",
    icon: Database,
    run: runDatabaseTest,
  },
  {
    id: "performance",
    title: "API Response Time",
    description: "Measures the response time of a backend request.",
    icon: Gauge,
    run: runPerformanceTest,
  },
];

// ------------------------------------------------------
// MANUAL TEST CATEGORIES
// ------------------------------------------------------

const TEST_CATEGORIES = [
  {
    id: "functional",
    title: "Functional Testing",
    description: "Verify the main EventSphere application workflows.",
    icon: CheckCircle2,
    tests: [
      "Event creation and scheduling",
      "Attendee registration",
      "QR ticket verification",
      "Vendor management and approvals",
      "Budget and expense tracking",
      "Analytics and report generation",
    ],
  },
  {
    id: "performance",
    title: "Performance Testing",
    description: "Verify application response time and API behaviour.",
    icon: Activity,
    tests: [
      "Backend API response time",
      "Database connectivity",
      "Repeated API response measurements",
      "Application behaviour during slow responses",
    ],
  },
  {
    id: "security",
    title: "Security Testing",
    description: "Verify authentication, authorization and input validation.",
    icon: LockKeyhole,
    tests: [
      "User authentication",
      "Role-based page access",
      "Protected API access",
      "Form input validation",
      "Invalid session handling",
    ],
  },
  {
    id: "usability",
    title: "Usability Testing",
    description: "Verify navigation, layout and responsive behaviour.",
    icon: Smartphone,
    tests: [
      "Desktop layout",
      "Tablet layout",
      "Mobile responsiveness",
      "Form usability and error messages",
      "Navigation and accessibility",
    ],
  },
  {
    id: "load",
    title: "Load Testing",
    description: "Verify application behaviour with large attendee datasets.",
    icon: Users,
    tests: [
      "10,000+ attendee record simulation",
      "Large dataset retrieval",
      "Concurrent request handling",
      "Database performance under load",
    ],
  },
];

// ------------------------------------------------------
// HELPER FUNCTIONS
// ------------------------------------------------------

function formatMilliseconds(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "N/A";
  }

  return `${value.toFixed(2)} ms`;
}

function getStatusLabel(status) {
  if (status === "passed") return "Passed";
  if (status === "failed") return "Failed";
  return "Not Run";
}

function getStatusClass(status) {
  if (status === "passed") return "st-passed";
  if (status === "failed") return "st-failed";
  return "st-pending";
}

// ------------------------------------------------------
// MAIN COMPONENT
// ------------------------------------------------------

export default function SystemTesting() {
  const [diagnosticResults, setDiagnosticResults] = useState({});
  const [manualResults, setManualResults] = useState({});
  const [runningTests, setRunningTests] = useState({});
  const [runningAll, setRunningAll] = useState(false);

  const [performanceHistory, setPerformanceHistory] = useState([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [lastRun, setLastRun] = useState(null);

  // ----------------------------------------------------
  // RUN ONE BACKEND DIAGNOSTIC
  // ----------------------------------------------------

  async function executeDiagnostic(test) {
    const startedAt = performance.now();

    setRunningTests((previous) => ({
      ...previous,
      [test.id]: true,
    }));

    try {
      const data = await test.run();

      const elapsed = performance.now() - startedAt;

      const passed =
        data?.success !== false &&
        data?.status !== "failed" &&
        data?.status !== "error";

      const backendResponseTime = Number(data?.response_time_ms);

      const responseTime =
        Number.isFinite(backendResponseTime) &&
        backendResponseTime >= 0
          ? backendResponseTime
          : elapsed;

      const result = {
        status: passed ? "passed" : "failed",
        message:
          data?.message ||
          (passed
            ? "Test completed successfully."
            : "Test failed."),
        responseTime,
        checkedAt: new Date().toLocaleString(),
        details: data,
      };

      setDiagnosticResults((previous) => ({
        ...previous,
        [test.id]: result,
      }));

      // Store actual performance measurements.
      if (test.id === "performance" && passed) {
        setPerformanceHistory((previous) => [
          ...previous,
          {
            sample: previous.length + 1,
            responseTime: Number(responseTime.toFixed(2)),
            label: new Date().toLocaleTimeString(),
          },
        ].slice(-10));
      }

      return result;
    } catch (error) {
      const result = {
        status: "failed",
        message: error?.message || "Unable to connect to backend.",
        responseTime: null,
        checkedAt: new Date().toLocaleString(),
        details: null,
      };

      setDiagnosticResults((previous) => ({
        ...previous,
        [test.id]: result,
      }));

      return result;
    } finally {
      setRunningTests((previous) => ({
        ...previous,
        [test.id]: false,
      }));
    }
  }

  // ----------------------------------------------------
  // RUN ALL BACKEND DIAGNOSTICS
  // ----------------------------------------------------

  async function runAllDiagnostics() {
    if (runningAll) return;

    setRunningAll(true);

    try {
      for (const test of DIAGNOSTIC_TESTS) {
        await executeDiagnostic(test);
      }

      setLastRun(new Date().toLocaleString());
    } finally {
      setRunningAll(false);
    }
  }

  // ----------------------------------------------------
  // RECORD MANUAL TEST RESULTS
  // ----------------------------------------------------

  function recordManualResult(categoryId, testName, status) {
    const key = `${categoryId}:${testName}`;

    setManualResults((previous) => ({
      ...previous,
      [key]: {
        status,
        checkedAt: new Date().toLocaleString(),
      },
    }));
  }

  // ----------------------------------------------------
  // DIAGNOSTIC SUMMARY
  // ----------------------------------------------------

  const diagnosticSummary = useMemo(() => {
    const results = Object.values(diagnosticResults);

    const passed = results.filter(
      (result) => result.status === "passed"
    ).length;

    const failed = results.filter(
      (result) => result.status === "failed"
    ).length;

    return {
      total: results.length,
      passed,
      failed,
      successRate:
        results.length > 0
          ? ((passed / results.length) * 100).toFixed(1)
          : null,
    };
  }, [diagnosticResults]);

  // ----------------------------------------------------
  // AVERAGE RESPONSE TIME
  // ----------------------------------------------------

  const averageResponseTime = useMemo(() => {
    const values = performanceHistory.map(
      (item) => item.responseTime
    );

    if (values.length === 0) return null;

    return (
      values.reduce((total, value) => total + value, 0) /
      values.length
    );
  }, [performanceHistory]);

  // ----------------------------------------------------
  // MANUAL TEST SUMMARY
  // ----------------------------------------------------

  const manualSummary = useMemo(() => {
    const results = Object.values(manualResults);

    return {
      total: results.length,
      passed: results.filter(
        (item) => item.status === "passed"
      ).length,
      failed: results.filter(
        (item) => item.status === "failed"
      ).length,
    };
  }, [manualResults]);

  // ----------------------------------------------------
  // OVERALL SUMMARY
  // ----------------------------------------------------

  const allRecordedTests = {
    total: diagnosticSummary.total + manualSummary.total,
    passed: diagnosticSummary.passed + manualSummary.passed,
    failed: diagnosticSummary.failed + manualSummary.failed,
  };

  const overallSuccessRate =
    allRecordedTests.total > 0
      ? (
          (allRecordedTests.passed / allRecordedTests.total) *
          100
        ).toFixed(1)
      : null;

  // ----------------------------------------------------
  // CATEGORY STATISTICS
  // ----------------------------------------------------

  function getCategoryStats(category) {
    const results = category.tests
      .map((test) => manualResults[`${category.id}:${test}`])
      .filter(Boolean);

    const passed = results.filter(
      (item) => item.status === "passed"
    ).length;

    const failed = results.filter(
      (item) => item.status === "failed"
    ).length;

    return {
      completed: results.length,
      passed,
      failed,
      total: category.tests.length,
      status:
        failed > 0
          ? "failed"
          : results.length === category.tests.length
            ? "passed"
            : results.length > 0
              ? "in-progress"
              : "pending",
    };
  }

  // ----------------------------------------------------
  // SECURITY STATISTICS
  // ----------------------------------------------------

  const securityCategory = TEST_CATEGORIES.find(
    (item) => item.id === "security"
  );

  const securityStats = getCategoryStats(securityCategory);

  // ----------------------------------------------------
  // DOWNLOAD TEST REPORT
  // ----------------------------------------------------

  function downloadReport() {
    const lines = [
      "EVENTSPHERE - MILESTONE 4 DAY 5 TEST REPORT",
      `Generated: ${new Date().toLocaleString()}`,
      "",
      "BACKEND DIAGNOSTICS",
      "",
    ];

    DIAGNOSTIC_TESTS.forEach((test) => {
      const result = diagnosticResults[test.id];

      lines.push(
        `${test.title}: ${
          result ? getStatusLabel(result.status) : "Not Run"
        }`
      );

      if (result) {
        lines.push(`Message: ${result.message}`);

        if (result.responseTime !== null) {
          lines.push(
            `Response time: ${formatMilliseconds(result.responseTime)}`
          );
        }

        lines.push(`Checked at: ${result.checkedAt}`);
      }

      lines.push("");
    });

    lines.push("MANUAL TESTING");

    TEST_CATEGORIES.forEach((category) => {
      lines.push("");
      lines.push(category.title);

      category.tests.forEach((testName) => {
        const result =
          manualResults[`${category.id}:${testName}`];

        lines.push(
          `${testName}: ${
            result ? getStatusLabel(result.status) : "Not Run"
          }`
        );
      });
    });

    lines.push("");
    lines.push("SUMMARY");
    lines.push(`Recorded test cases: ${allRecordedTests.total}`);
    lines.push(`Passed: ${allRecordedTests.passed}`);
    lines.push(`Failed: ${allRecordedTests.failed}`);
    lines.push(
      `Success rate: ${overallSuccessRate ?? "N/A"}%`
    );
    lines.push(
      "Note: Unexecuted tests are not included in the success rate."
    );
    lines.push(
      "10,000+ attendee load testing must be separately executed."
    );

    const blob = new Blob(
      [lines.join("\n")],
      { type: "text/plain;charset=utf-8" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "EventSphere-Day5-Test-Report.txt";

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
  }

  // ----------------------------------------------------
  // RESET RESULTS
  // ----------------------------------------------------

  function resetResults() {
    if (runningAll || Object.values(runningTests).some(Boolean)) {
      return;
    }

    setDiagnosticResults({});
    setManualResults({});
    setPerformanceHistory([]);
    setLastRun(null);
    setActiveCategory("all");
  }

  // ----------------------------------------------------
  // CATEGORY FILTER
  // ----------------------------------------------------

  const filteredCategories =
    activeCategory === "all"
      ? TEST_CATEGORIES
      : TEST_CATEGORIES.filter(
          (category) => category.id === activeCategory
        );

  const totalDefinedTests = TEST_CATEGORIES.reduce(
    (total, category) => total + category.tests.length,
    0
  );

  const recordedManualCount = manualSummary.total;

  // ----------------------------------------------------
  // RENDER
  // ----------------------------------------------------

  return (
    <main className="system-testing-page">

      {/* HEADER */}

      <header className="st-header">
        <div className="st-header-left">
          <div className="st-header-icon">
            <ShieldCheck size={32} />
          </div>

          <div>
            <span className="st-eyebrow">
              MILESTONE 4 · DAY 5
            </span>

            <h1>Testing &amp; Performance</h1>

            <p>
              Ensure quality, security and optimal performance
              of the EventSphere application.
            </p>
          </div>
        </div>

        <div className="st-header-actions">
          <button
            type="button"
            className="st-secondary-button"
            onClick={resetResults}
            disabled={
              runningAll || Object.values(runningTests).some(Boolean)
            }
          >
            <RefreshCw size={16} />
            Reset
          </button>

          <button
            type="button"
            className="st-primary-button"
            onClick={runAllDiagnostics}
            disabled={runningAll}
          >
            <Play size={16} />

            {runningAll ? "Running..." : "Run Full Diagnostics"}
          </button>
        </div>
      </header>

      {/* SUMMARY CARDS */}

      <section className="st-summary-grid">

        <article className="st-summary-card st-green">
          <div className="st-summary-icon">
            <CheckCircle2 size={25} />
          </div>

          <div>
            <span>Test Success Rate</span>

            <strong>
              {overallSuccessRate === null
                ? "—"
                : `${overallSuccessRate}%`}
            </strong>

            <small>
              {allRecordedTests.passed} passed ·{" "}
              {allRecordedTests.failed} failed
            </small>
          </div>
        </article>

        <article className="st-summary-card st-purple">
          <div className="st-summary-icon">
            <Clock3 size={25} />
          </div>

          <div>
            <span>Avg Response Time</span>

            <strong>
              {averageResponseTime === null
                ? "—"
                : formatMilliseconds(averageResponseTime)}
            </strong>

            <small>
              {performanceHistory.length} measured samples
            </small>
          </div>
        </article>

        <article className="st-summary-card st-blue">
          <div className="st-summary-icon">
            <BarChart3 size={25} />
          </div>

          <div>
            <span>Performance Score</span>
            <strong>Not rated</strong>

            <small>No scoring benchmark configured</small>
          </div>
        </article>

        <article className="st-summary-card st-orange">
          <div className="st-summary-icon">
            <LockKeyhole size={25} />
          </div>

          <div>
            <span>Security Status</span>

            <strong>
              {securityStats.status === "passed"
                ? "Completed"
                : securityStats.status === "failed"
                  ? "Issues Found"
                  : "Pending"}
            </strong>

            <small>
              {securityStats.completed}/{securityStats.total} checks
              recorded
            </small>
          </div>
        </article>

      </section>

      {/* PERFORMANCE AND BACKEND DIAGNOSTICS */}

      <section className="st-main-grid">

        {/* PERFORMANCE CHART */}

        <article className="st-panel st-performance-panel">
          <div className="st-panel-heading">
            <div>
              <h2>
                <Activity size={20} />
                Performance Overview
              </h2>

              <p>
                Actual response-time measurements from executed
                performance checks.
              </p>
            </div>

            <span className="st-live-label">
              Measured data
            </span>
          </div>

          {performanceHistory.length > 0 ? (
            <div className="st-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={performanceHistory}>
                  <defs>
                    <linearGradient
                      id="stResponseGradient"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="#6945e8"
                        stopOpacity={0.28}
                      />

                      <stop
                        offset="95%"
                        stopColor="#6945e8"
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>

                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#e9eaf3"
                  />

                  <XAxis
                    dataKey="sample"
                    tickFormatter={(value) => `#${value}`}
                    tick={{ fontSize: 11, fill: "#777c92" }}
                  />

                  <YAxis
                    tick={{ fontSize: 11, fill: "#777c92" }}
                    width={55}
                    label={{
                      value: "Milliseconds",
                      angle: -90,
                      position: "insideLeft",
                      style: {
                        fontSize: 11,
                        fill: "#777c92",
                      },
                    }}
                  />

                  <Tooltip
                    formatter={(value) => [
                      `${Number(value).toFixed(2)} ms`,
                      "Response time",
                    ]}
                    labelFormatter={(value) => `Sample ${value}`}
                  />

                  <Area
                    type="monotone"
                    dataKey="responseTime"
                    stroke="#7047eb"
                    strokeWidth={3}
                    fill="url(#stResponseGradient)"
                    activeDot={{ r: 6 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="st-empty-chart">
              <BarChart3 size={36} />

              <strong>No performance measurements yet</strong>

              <p>
                Run the backend response-time test to generate
                your actual performance chart.
              </p>

              <button
                type="button"
                onClick={() =>
                  executeDiagnostic(DIAGNOSTIC_TESTS[2])
                }
                disabled={runningTests.performance || runningAll}
              >
                <Play size={14} />
                {runningTests.performance
                  ? "Running..."
                  : "Run Performance Test"}
              </button>
            </div>
          )}

          <div className="st-chart-footer">
            <span>
              <span className="st-legend-dot" />
              API response time
            </span>

            <span>
              {performanceHistory.length} samples collected
            </span>
          </div>
        </article>

        {/* BACKEND DIAGNOSTICS */}

        <article className="st-panel st-diagnostics-panel">
          <div className="st-panel-heading">
            <div>
              <h2>
                <ShieldCheck size={20} />
                Backend Test Results
              </h2>

              <p>Live diagnostic checks</p>
            </div>
          </div>

          <div className="st-diagnostic-list">
            {DIAGNOSTIC_TESTS.map((test) => {
              const Icon = test.icon;
              const result = diagnosticResults[test.id];
              const isRunning = Boolean(runningTests[test.id]);

              return (
                <div className="st-diagnostic-row" key={test.id}>
                  <div className="st-diagnostic-icon">
                    <Icon size={19} />
                  </div>

                  <div className="st-diagnostic-info">
                    <strong>{test.title}</strong>

                    <small>
                      {result
                        ? result.message
                        : "Waiting for test execution"}
                    </small>

                    {result?.responseTime !== null &&
                      result?.responseTime !== undefined && (
                        <small>
                          Response: {formatMilliseconds(result.responseTime)}
                        </small>
                      )}
                  </div>

                  <span
                    className={`st-status ${getStatusClass(
                      result?.status
                    )}`}
                  >
                    {isRunning
                      ? "Running"
                      : getStatusLabel(result?.status)}
                  </span>

                  <button
                    type="button"
                    className="st-icon-button"
                    title={`Run ${test.title}`}
                    onClick={() => executeDiagnostic(test)}
                    disabled={isRunning || runningAll}
                  >
                    <RefreshCw
                      size={15}
                      className={isRunning ? "st-spinning" : ""}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="st-diagnostic-footer">
            {diagnosticSummary.total === 3 &&
            diagnosticSummary.failed === 0 ? (
              <>
                <CheckCircle2 size={18} />
                All backend diagnostics passed.
              </>
            ) : (
              <>
                <AlertCircle size={18} />
                {diagnosticSummary.total}/3 diagnostics completed.
              </>
            )}
          </div>
        </article>

      </section>

      {/* TESTING CATEGORIES */}

      <section className="st-panel st-categories-panel">

        <div className="st-panel-heading st-category-heading">
          <div>
            <h2>
              <FileText size={20} />
              Day 5 Testing Categories
            </h2>

            <p>
              Record results after executing the corresponding
              application tests.
            </p>
          </div>

          <div className="st-category-progress">
            {recordedManualCount}/{totalDefinedTests} recorded
          </div>
        </div>

        {/* FILTER TABS */}

        <div className="st-filter-tabs">
          {[
            { id: "all", label: "All Tests" },
            { id: "functional", label: "Functional" },
            { id: "performance", label: "Performance" },
            { id: "security", label: "Security" },
            { id: "usability", label: "Usability" },
            { id: "load", label: "Load Testing" },
          ].map((filter) => (
            <button
              key={filter.id}
              type="button"
              className={
                activeCategory === filter.id
                  ? "st-filter-active"
                  : ""
              }
              onClick={() => setActiveCategory(filter.id)}
            >
              {filter.label}
            </button>
          ))}
        </div>

        {/* CATEGORY CARDS */}

        <div className="st-category-list">
          {filteredCategories.map((category) => {
            const Icon = category.icon;
            const stats = getCategoryStats(category);

            return (
              <article
                className="st-category-card"
                key={category.id}
              >
                <div className="st-category-top">
                  <div className="st-category-title">
                    <div className="st-category-icon">
                      <Icon size={21} />
                    </div>

                    <div>
                      <h3>{category.title}</h3>
                      <p>{category.description}</p>
                    </div>
                  </div>

                  <span
                    className={`st-status ${getStatusClass(
                      stats.status === "in-progress"
                        ? null
                        : stats.status
                    )}`}
                  >
                    {stats.status === "in-progress"
                      ? "In Progress"
                      : getStatusLabel(stats.status)}
                  </span>
                </div>

                {/* PROGRESS BAR */}

                <div className="st-progress-track">
                  <div
                    className="st-progress-fill"
                    style={{
                      width: `${
                        (stats.completed / stats.total) * 100
                      }%`,
                    }}
                  />
                </div>

                <div className="st-category-count">
                  {stats.completed}/{stats.total} tests recorded

                  <span>
                    {stats.passed} passed · {stats.failed} failed
                  </span>
                </div>

                {/* MANUAL TEST CASES */}

                <div className="st-manual-test-list">
                  {category.tests.map((testName) => {
                    const key = `${category.id}:${testName}`;
                    const result = manualResults[key];

                    return (
                      <div
                        className="st-manual-test-row"
                        key={key}
                      >
                        <div className="st-manual-test-name">
                          {result?.status === "passed" ? (
                            <CheckCircle2
                              size={16}
                              className="st-green-icon"
                            />
                          ) : result?.status === "failed" ? (
                            <XCircle
                              size={16}
                              className="st-red-icon"
                            />
                          ) : (
                            <span className="st-empty-circle" />
                          )}

                          <span>{testName}</span>
                        </div>

                        <div className="st-manual-actions">
                          <span
                            className={`st-status ${getStatusClass(
                              result?.status
                            )}`}
                          >
                            {getStatusLabel(result?.status)}
                          </span>

                          <button
                            type="button"
                            className="st-mark-pass"
                            onClick={() =>
                              recordManualResult(
                                category.id,
                                testName,
                                "passed"
                              )
                            }
                            title="Record as passed after testing"
                          >
                            Pass
                          </button>

                          <button
                            type="button"
                            className="st-mark-fail"
                            onClick={() =>
                              recordManualResult(
                                category.id,
                                testName,
                                "failed"
                              )
                            }
                            title="Record as failed after testing"
                          >
                            Fail
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* LOAD TEST WARNING */}

                {category.id === "load" && (
                  <div className="st-load-warning">
                    <AlertCircle size={17} />

                    <p>
                      The current frontend does not execute a
                      10,000+ attendee load test. Do not mark these
                      checks as passed until a real load test has
                      been executed.
                    </p>
                  </div>
                )}

              </article>
            );
          })}
        </div>
      </section>

      {/* LOAD TEST AND SECURITY SUMMARY */}

      <section className="st-bottom-grid">

        {/* LOAD TEST */}

        <article className="st-panel st-load-panel">
          <div className="st-panel-heading">
            <div>
              <h2>
                <Users size={20} />
                Load Test Results
              </h2>

              <p>Large attendee dataset testing</p>
            </div>
          </div>

          <div className="st-load-metrics">
            <div>
              <strong>Not run</strong>
              <span>Simulated attendees</span>
            </div>

            <div>
              <strong>—</strong>
              <span>Peak response time</span>
            </div>
          </div>

          <div className="st-load-status">
            <AlertCircle size={17} />

            <span>
              10,000+ attendee performance testing is pending.
            </span>
          </div>
        </article>

        {/* SECURITY SUMMARY */}

        <article className="st-panel st-security-panel">
          <div className="st-panel-heading">
            <div>
              <h2>
                <LockKeyhole size={20} />
                Security Scan Summary
              </h2>

              <p>Manual security verification progress</p>
            </div>
          </div>

          <div className="st-security-content">
            <div className="st-security-ring">
              <ShieldCheck size={35} />

              <strong>
                {securityStats.total > 0
                  ? `${Math.round(
                      (securityStats.completed / securityStats.total) *
                      100
                    )}%`
                  : "—"}
              </strong>

              <span>Checks recorded</span>
            </div>

            <div className="st-security-details">
              {securityCategory.tests.map((testName) => {
                const result =
                  manualResults[`security:${testName}`];

                return (
                  <div key={testName}>
                    {result?.status === "passed" ? (
                      <CheckCircle2
                        size={16}
                        className="st-green-icon"
                      />
                    ) : result?.status === "failed" ? (
                      <XCircle
                        size={16}
                        className="st-red-icon"
                      />
                    ) : (
                      <Clock3
                        size={16}
                        className="st-pending-icon"
                      />
                    )}

                    <span>{testName}</span>

                    <strong>
                      {getStatusLabel(result?.status)}
                    </strong>
                  </div>
                );
              })}
            </div>
          </div>
        </article>

      </section>

      {/* FINAL TESTING REPORT */}

      <section className="st-panel st-report-panel">

        <div className="st-panel-heading">
          <div>
            <h2>
              <FileText size={20} />
              Testing Summary
            </h2>

            <p>
              Summary of diagnostic and manually recorded test cases.
            </p>
          </div>

          <button
            type="button"
            className="st-primary-button"
            onClick={downloadReport}
          >
            <Download size={16} />
            Download Report
          </button>
        </div>

        <div className="st-report-grid">
          <div>
            <span>Total Defined Manual Tests</span>
            <strong>{totalDefinedTests}</strong>
          </div>

          <div>
            <span>Manual Tests Recorded</span>
            <strong>{manualSummary.total}</strong>
          </div>

          <div>
            <span>Diagnostic Tests Recorded</span>
            <strong>{diagnosticSummary.total}</strong>
          </div>

          <div>
            <span>Total Passed</span>
            <strong className="st-green-text">
              {allRecordedTests.passed}
            </strong>
          </div>

          <div>
            <span>Total Failed</span>
            <strong className="st-red-text">
              {allRecordedTests.failed}
            </strong>
          </div>

          <div>
            <span>Success Rate</span>
            <strong>
              {overallSuccessRate === null
                ? "—"
                : `${overallSuccessRate}%`}
            </strong>
          </div>
        </div>

        <div className="st-report-note">
          <AlertCircle size={17} />

          <p>
            Results recorded on this page are temporary and will
            reset when the page is reloaded. They are not yet
            stored in MongoDB. Download the report before leaving
            the page to preserve the current results.
          </p>
        </div>

        {lastRun && (
          <div className="st-last-run">
            Last full diagnostic execution: {lastRun}
          </div>
        )}

      </section>

    </main>
  );
}
