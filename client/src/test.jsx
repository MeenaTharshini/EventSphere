
import { useState } from "react";

const API_BASE = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api"
).replace(/\/+$/, "");

const ENDPOINTS = [
  { label: "Events", path: "/events" },
  { label: "Venues", path: "/venues" },
  { label: "Resources", path: "/resources" },
  { label: "Vendors", path: "/vendors" },
  { label: "Sponsorships", path: "/sponsorships" },
  { label: "Notifications", path: "/notifications" },
  { label: "Tickets", path: "/tickets" },
  { label: "Attendees", path: "/attendees" },
  { label: "Health check", path: "/health" },
];

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

function getStoredToken() {
  return (
    localStorage.getItem("token") ||
    sessionStorage.getItem("token") ||
    localStorage.getItem("access_token") ||
    sessionStorage.getItem("access_token") ||
    ""
  );
}

function formatResponse(data) {
  if (typeof data === "string") {
    return data;
  }

  return JSON.stringify(data, null, 2);
}

export default function Test() {
  const [method, setMethod] = useState("GET");
  const [path, setPath] = useState("/events");
  const [body, setBody] = useState(
    JSON.stringify(
      {
        name: "Test Event",
      },
      null,
      2
    )
  );

  const [useAuth, setUseAuth] = useState(true);
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState(null);
  const [error, setError] = useState("");
  const [requestTime, setRequestTime] = useState(null);

  const token = getStoredToken();

  const handleEndpointChange = (event) => {
    const selectedPath = event.target.value;
    setPath(selectedPath);
  };

  const handleRequest = async () => {
    setLoading(true);
    setResponse(null);
    setError("");
    setRequestTime(null);

    const startedAt = performance.now();

    try {
      const cleanPath = path.trim();

      if (!cleanPath) {
        throw new Error("Please enter an API endpoint.");
      }

      const normalizedPath = cleanPath.startsWith("/")
        ? cleanPath
        : `/${cleanPath}`;

      const url = `${API_BASE}${normalizedPath}`;

      const headers = {
        Accept: "application/json",
      };

      if (useAuth && token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const options = {
        method,
        headers,
      };

      if (["POST", "PUT", "PATCH"].includes(method)) {
        headers["Content-Type"] = "application/json";

        if (body.trim()) {
          try {
            JSON.parse(body);
          } catch {
            throw new Error("Request body must be valid JSON.");
          }

          options.body = body;
        }
      }

      const res = await fetch(url, options);

      const contentType = res.headers.get("content-type") || "";

      let data;

      if (contentType.includes("application/json")) {
        data = await res.json();
      } else {
        data = await res.text();
      }

      setResponse({
        status: res.status,
        statusText: res.statusText,
        ok: res.ok,
        data,
        url,
        method,
      });

      if (!res.ok) {
        setError(
          `Request failed with status ${res.status} ${res.statusText}`
        );
      }
    } catch (err) {
      setError(err.message || "Something went wrong while calling the API.");
    } finally {
      setRequestTime(Math.round(performance.now() - startedAt));
      setLoading(false);
    }
  };

  const handleClear = () => {
    setResponse(null);
    setError("");
    setRequestTime(null);
  };

  const handleCopyResponse = async () => {
    if (!response) return;

    try {
      await navigator.clipboard.writeText(
        formatResponse(response.data)
      );
    } catch {
      setError("Unable to copy response. Check browser clipboard permissions.");
    }
  };

  const statusColor = response?.ok ? "#16a34a" : "#dc2626";

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>API Testing</h1>
          <p style={styles.subtitle}>
            Test and inspect your EventSphere backend endpoints.
          </p>
        </div>

        <div
          style={{
            ...styles.connectionBadge,
            background: "#eff6ff",
            color: "#1d4ed8",
          }}
        >
          <span style={styles.statusDot} />
          API configured
        </div>
      </div>

      <section style={styles.card}>
        <h2 style={styles.sectionTitle}>Request</h2>

        <div style={styles.field}>
          <label style={styles.label}>API Base URL</label>
          <div style={styles.baseUrl}>{API_BASE}</div>
        </div>

        <div style={styles.requestRow}>
          <div style={styles.field}>
            <label style={styles.label}>Method</label>
            <select
              value={method}
              onChange={(event) => setMethod(event.target.value)}
              style={styles.select}
            >
              {METHODS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div style={{ ...styles.field, flex: 1 }}>
            <label style={styles.label}>Common endpoints</label>
            <select
              value={ENDPOINTS.some((item) => item.path === path) ? path : ""}
              onChange={handleEndpointChange}
              style={styles.select}
            >
              <option value="">Select endpoint</option>
              {ENDPOINTS.map((item) => (
                <option key={item.path} value={item.path}>
                  {item.label} — {item.path}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={styles.field}>
          <label style={styles.label}>Endpoint path</label>
          <input
            value={path}
            onChange={(event) => setPath(event.target.value)}
            placeholder="/events"
            style={styles.input}
          />
        </div>

        <div style={styles.authRow}>
          <label style={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={useAuth}
              onChange={(event) => setUseAuth(event.target.checked)}
            />
            Include authentication token
          </label>

          <span style={styles.tokenStatus}>
            {token ? "Token found" : "No token found"}
          </span>
        </div>

        {["POST", "PUT", "PATCH"].includes(method) && (
          <div style={styles.field}>
            <label style={styles.label}>JSON request body</label>
            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={8}
              spellCheck={false}
              style={styles.textarea}
            />
          </div>
        )}

        <div style={styles.buttonRow}>
          <button
            type="button"
            onClick={handleRequest}
            disabled={loading}
            style={{
              ...styles.primaryButton,
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? "Sending request..." : "Send Request"}
          </button>

          <button
            type="button"
            onClick={handleClear}
            style={styles.secondaryButton}
          >
            Clear Response
          </button>
        </div>
      </section>

      <section style={styles.card}>
        <div style={styles.responseHeader}>
          <h2 style={styles.sectionTitle}>Response</h2>

          {response && (
            <button
              type="button"
              onClick={handleCopyResponse}
              style={styles.secondaryButton}
            >
              Copy response
            </button>
          )}
        </div>

        {loading && (
          <div style={styles.message}>
            Sending request to backend...
          </div>
        )}

        {error && (
          <div style={styles.errorBox}>
            <strong>Request error</strong>
            <p style={{ margin: "6px 0 0" }}>{error}</p>
          </div>
        )}

        {response && (
          <>
            <div style={styles.responseMeta}>
              <span
                style={{
                  ...styles.statusBadge,
                  background: response.ok ? "#dcfce7" : "#fee2e2",
                  color: statusColor,
                }}
              >
                {response.status} {response.statusText}
              </span>

              <span style={styles.metaText}>
                {requestTime} ms
              </span>
            </div>

            <div style={styles.responseUrl}>
              <strong>{response.method}</strong> {response.url}
            </div>

            <pre style={styles.responseBody}>
              {formatResponse(response.data)}
            </pre>
          </>
        )}

        {!loading && !response && !error && (
          <div style={styles.emptyState}>
            Choose an endpoint and click <strong>Send Request</strong> to
            see the backend response here.
          </div>
        )}
      </section>

      <p style={styles.footer}>
        Note: Use GET requests for checking data. POST, PUT, PATCH, and
        DELETE requests can change your database.
      </p>
    </div>
  );
}

const styles = {
  page: {
    padding: "28px",
    maxWidth: "1100px",
    margin: "0 auto",
    color: "var(--text-primary, #e5e7eb)",
    fontFamily: "inherit",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "16px",
    flexWrap: "wrap",
    marginBottom: "24px",
  },
  title: {
    fontSize: "28px",
    fontWeight: 700,
    margin: 0,
  },
  subtitle: {
    margin: "8px 0 0",
    color: "var(--text-secondary, #9ca3af)",
  },
  connectionBadge: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "8px 12px",
    borderRadius: "20px",
    fontSize: "13px",
    fontWeight: 600,
  },
  statusDot: {
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    background: "#2563eb",
  },
  card: {
    background: "var(--card-bg, #1f2937)",
    border: "1px solid var(--border-color, #374151)",
    borderRadius: "14px",
    padding: "22px",
    marginBottom: "20px",
  },
  sectionTitle: {
    fontSize: "18px",
    fontWeight: 650,
    margin: "0 0 18px",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    marginBottom: "16px",
    minWidth: 0,
  },
  label: {
    fontSize: "13px",
    fontWeight: 600,
    color: "var(--text-secondary, #9ca3af)",
  },
  baseUrl: {
    padding: "12px",
    borderRadius: "8px",
    background: "var(--input-bg, #111827)",
    border: "1px solid var(--border-color, #374151)",
    fontSize: "14px",
    overflowWrap: "anywhere",
  },
  requestRow: {
    display: "flex",
    gap: "14px",
    flexWrap: "wrap",
  },
  select: {
    width: "100%",
    padding: "11px 12px",
    borderRadius: "8px",
    border: "1px solid var(--border-color, #374151)",
    background: "var(--input-bg, #111827)",
    color: "inherit",
    fontSize: "14px",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "12px",
    borderRadius: "8px",
    border: "1px solid var(--border-color, #374151)",
    background: "var(--input-bg, #111827)",
    color: "inherit",
    fontSize: "14px",
  },
  textarea: {
    width: "100%",
    boxSizing: "border-box",
    padding: "14px",
    borderRadius: "8px",
    border: "1px solid var(--border-color, #374151)",
    background: "var(--input-bg, #111827)",
    color: "inherit",
    fontFamily: "monospace",
    fontSize: "13px",
    resize: "vertical",
  },
  authRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "10px",
    margin: "8px 0 18px",
  },
  checkboxLabel: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    fontSize: "14px",
  },
  tokenStatus: {
    fontSize: "12px",
    color: "var(--text-secondary, #9ca3af)",
  },
  buttonRow: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
  },
  primaryButton: {
    border: "none",
    borderRadius: "8px",
    padding: "11px 18px",
    background: "#2563eb",
    color: "#ffffff",
    fontWeight: 600,
    cursor: "pointer",
  },
  secondaryButton: {
    border: "1px solid var(--border-color, #4b5563)",
    borderRadius: "8px",
    padding: "10px 14px",
    background: "transparent",
    color: "inherit",
    fontWeight: 500,
    cursor: "pointer",
  },
  responseHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    flexWrap: "wrap",
  },
  responseMeta: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    marginBottom: "12px",
  },
  statusBadge: {
    padding: "6px 10px",
    borderRadius: "6px",
    fontSize: "13px",
    fontWeight: 700,
  },
  metaText: {
    fontSize: "13px",
    color: "var(--text-secondary, #9ca3af)",
  },
  responseUrl: {
    fontSize: "12px",
    color: "var(--text-secondary, #9ca3af)",
    marginBottom: "12px",
    overflowWrap: "anywhere",
  },
  responseBody: {
    margin: 0,
    padding: "16px",
    borderRadius: "8px",
    background: "var(--input-bg, #111827)",
    border: "1px solid var(--border-color, #374151)",
    color: "var(--text-primary, #e5e7eb)",
    fontSize: "13px",
    lineHeight: 1.6,
    overflowX: "auto",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    maxHeight: "500px",
    overflowY: "auto",
  },
  errorBox: {
    padding: "14px",
    borderRadius: "8px",
    background: "#7f1d1d",
    color: "#fee2e2",
    fontSize: "14px",
    marginBottom: "14px",
  },
  message: {
    padding: "14px",
    color: "var(--text-secondary, #9ca3af)",
  },
  emptyState: {
    padding: "30px 16px",
    textAlign: "center",
    color: "var(--text-secondary, #9ca3af)",
    fontSize: "14px",
    lineHeight: 1.6,
  },
  footer: {
    fontSize: "12px",
    lineHeight: 1.6,
    color: "var(--text-secondary, #9ca3af)",
  },
};
