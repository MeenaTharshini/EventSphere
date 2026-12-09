import { useCallback, useEffect, useMemo, useState } from "react";

import {
  getResources,
  createResource,
  updateResource,
  deleteResource,
} from "./api";

import "./Events.css"; // shared look: header, buttons, toolbar, cards, modal, form
import "./Resources.css"; // resource-only extras

/* -------------------- Constants -------------------- */

const PAGE_SIZE = 6;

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

const AVAILABILITY_STATUSES = ["Available", "Unavailable", "Maintenance"];

const EMPTY_FORM = {
  name: "",
  type: "Other",
  description: "",
  quantity: "1",
  unit_cost: "0",
  availability_status: "Available",
};

/* -------------------- Helpers -------------------- */

function getId(resource) {
  const id = resource?.id ?? resource?._id ?? resource?.resource_id;
  return id == null ? "" : String(id);
}

function getArray(data) {
  const options = [
    data,
    data?.data,
    data?.resources,
    data?.items,
    data?.data?.resources,
  ];

  return options.find(Array.isArray) ?? [];
}

function getErrorMessage(error, fallback) {
  const message = error?.message;
  return typeof message === "string" && message.trim() ? message : fallback;
}

function getStatus(resource) {
  const value = String(resource?.availability_status ?? "")
    .trim()
    .toLowerCase();

  if (value === "unavailable") return "Unavailable";
  if (value === "maintenance") return "Maintenance";

  return "Available";
}

function formatMoney(value) {
  const amount = Number(value ?? 0);

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

function getResourceName(resource) {
  return resource?.name ?? "Unnamed resource";
}

/* -------------------- Resources component -------------------- */

export default function Resources({ user }) {
  const [resources, setResources] = useState([]);
  const [form, setForm] = useState({ ...EMPTY_FORM });

  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);

  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const role = String(user?.role ?? user?.user?.role ?? "")
    .trim()
    .toLowerCase();

  const canManage = ["admin", "administrator", "organizer"].includes(role);

  /* -------------------- Load -------------------- */

  const loadResources = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      setResources(getArray(await getResources()));
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          "Unable to load resources. Check that the Python backend is running."
        )
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadResources();
  }, [loadResources]);

  /* -------------------- Stats, search and filters -------------------- */

  const stats = useMemo(
    () => ({
      total: resources.length,
      available: resources.filter((item) => getStatus(item) === "Available").length,
      unavailable: resources.filter((item) => getStatus(item) === "Unavailable").length,
      maintenance: resources.filter((item) => getStatus(item) === "Maintenance").length,
    }),
    [resources]
  );

  const filteredResources = useMemo(() => {
    const query = search.trim().toLowerCase();

    return resources.filter((resource) => {
      const matchesSearch =
        !query ||
        [
          resource?.name,
          resource?.type,
          resource?.description,
          resource?.availability_status,
        ].some((value) => String(value ?? "").toLowerCase().includes(query));

      const matchesType = typeFilter === "All" || resource?.type === typeFilter;
      const matchesStatus =
        statusFilter === "All" || getStatus(resource) === statusFilter;

      return matchesSearch && matchesType && matchesStatus;
    });
  }, [resources, search, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredResources.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const pageResources = filteredResources.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  /* -------------------- Form helpers -------------------- */

  function updateField(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
    setFormError("");
  }

  function openAddForm() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setFormError("");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEditForm(resource) {
    const id = getId(resource);

    if (!id) {
      setError("Cannot edit this resource because its ID is missing.");
      return;
    }

    setEditingId(id);
    setForm({
      name: resource?.name ?? "",
      type: RESOURCE_TYPES.includes(resource?.type) ? resource.type : "Other",
      description: resource?.description ?? "",
      quantity: String(resource?.quantity ?? 1),
      unit_cost: String(resource?.unit_cost ?? 0),
      availability_status: getStatus(resource),
    });
    setFormError("");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function closeForm() {
    if (saving) return;

    setShowForm(false);
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setFormError("");
  }

  function resetFilters() {
    setSearch("");
    setTypeFilter("All");
    setStatusFilter("All");
    setPage(1);
  }

  /* -------------------- Validation -------------------- */

  function validateForm() {
    const quantity = Number(form.quantity);
    const unitCost = Number(form.unit_cost);

    if (!form.name.trim()) return "Please enter a resource name.";
    if (form.name.trim().length > 150) return "The resource name cannot exceed 150 characters.";
    if (!RESOURCE_TYPES.includes(form.type)) return "Please select a valid resource type.";

    if (form.quantity.trim() === "" || !Number.isSafeInteger(quantity) || quantity < 0) {
      return "Quantity must be a non-negative whole number.";
    }

    if (form.unit_cost.trim() === "" || !Number.isFinite(unitCost) || unitCost < 0) {
      return "Please enter a valid non-negative unit cost.";
    }

    if (!AVAILABILITY_STATUSES.includes(form.availability_status)) {
      return "Please select a valid availability status.";
    }

    if (form.description.length > 1000) return "The description is too long.";

    return "";
  }

  /* -------------------- Create / update -------------------- */

  async function handleSubmit(event) {
    event.preventDefault();

    if (saving) return;

    if (!canManage) {
      setFormError("You do not have permission to manage resources.");
      return;
    }

    const message = validateForm();

    if (message) {
      setFormError(message);
      return;
    }

    const payload = {
      name: form.name.trim(),
      type: form.type,
      description: form.description.trim(),
      quantity: Number(form.quantity),
      unit_cost: Number(form.unit_cost),
      availability_status: form.availability_status,
    };

    setSaving(true);
    setFormError("");

    try {
      if (editingId !== null) {
        await updateResource(editingId, payload);
        setSuccess("Resource updated successfully.");
      } else {
        await createResource(payload);
        setSuccess("Resource added successfully.");
      }

      setShowForm(false);
      setEditingId(null);
      setForm({ ...EMPTY_FORM });
      setPage(1);

      await loadResources();
    } catch (err) {
      setFormError(
        getErrorMessage(err, "Unable to save the resource. Check the form and backend.")
      );
    } finally {
      setSaving(false);
    }
  }

  /* -------------------- Delete -------------------- */

  async function handleDelete(resource) {
    if (!canManage) {
      setError("You do not have permission to delete resources.");
      return;
    }

    const id = getId(resource);

    if (!id) {
      setError("Cannot delete this resource because its ID is missing.");
      return;
    }

    if (
      !window.confirm(
        `Delete "${getResourceName(resource)}"? This action cannot be undone.`
      )
    ) {
      return;
    }

    setError("");
    setSuccess("");
    setDeletingId(id);

    try {
      await deleteResource(id);
      setSuccess(`"${getResourceName(resource)}" was deleted.`);
      await loadResources();
    } catch (err) {
      setError(getErrorMessage(err, "Unable to delete the resource."));
    } finally {
      setDeletingId(null);
    }
  }

  /* -------------------- Render -------------------- */

  return (
    <section className="events-page resources-page">
      <header className="events-page-header">
        <div>
          <p className="events-eyebrow">RESOURCE MANAGEMENT</p>
          <h2>Resources</h2>
          <p>
            Manage event resources, track availability, and keep your inventory
            organized.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            className="events-primary-button"
            onClick={openAddForm}
          >
            + Add resource
          </button>
        )}
      </header>

      {error && (
        <div className="events-alert events-alert-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss error">
            ×
          </button>
        </div>
      )}

      {success && (
        <div className="events-alert events-alert-success" role="status">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess("")} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}

      {/* -------------------- Statistics -------------------- */}

      <section className="resources-stats" aria-label="Resource statistics">
        {[
          ["Total resources", stats.total, "Registered inventory", ""],
          ["Available", stats.available, "Ready to use", "available"],
          ["Unavailable", stats.unavailable, "Not available for use", "unavailable"],
          ["Maintenance", stats.maintenance, "Under maintenance", "maintenance"],
        ].map(([label, value, detail, tone]) => (
          <article className={`resources-stat ${tone}`} key={label}>
            <span>{label}</span>
            <strong>{value.toLocaleString("en-IN")}</strong>
            <small>{detail}</small>
          </article>
        ))}
      </section>

      {/* -------------------- Toolbar -------------------- */}

      <section className="events-toolbar resources-toolbar">
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Search resources..."
          aria-label="Search resources"
        />

        <select
          value={typeFilter}
          onChange={(event) => {
            setTypeFilter(event.target.value);
            setPage(1);
          }}
          aria-label="Filter resources by type"
        >
          <option value="All">All types</option>
          {RESOURCE_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
          aria-label="Filter resources by status"
        >
          <option value="All">All statuses</option>
          {AVAILABILITY_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>

        <div className="resources-toolbar-buttons">
          <button
            type="button"
            className="events-secondary-button"
            onClick={loadResources}
            disabled={loading}
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>

          <button
            type="button"
            className="events-secondary-button"
            onClick={resetFilters}
          >
            Reset
          </button>
        </div>
      </section>

      {/* -------------------- Resource cards -------------------- */}

      {loading ? (
        <div className="events-empty">Loading resources...</div>
      ) : pageResources.length === 0 ? (
        <div className="events-empty">
          <h3>No resources found</h3>
          <p>
            {resources.length === 0
              ? "Add a resource to get started."
              : "Try another name or change your filters."}
          </p>

          {canManage && resources.length === 0 && (
            <button
              type="button"
              className="events-primary-button"
              onClick={openAddForm}
            >
              Add your first resource
            </button>
          )}
        </div>
      ) : (
        <div className="events-grid">
          {pageResources.map((resource, index) => {
            const id = getId(resource);
            const status = getStatus(resource);

            return (
              <article className="events-card" key={id || `${resource?.name}-${index}`}>
                <div className="events-card-top">
                  <span className={`events-status status-${status.toLowerCase()}`}>
                    {status}
                  </span>
                  <span className="events-card-date">
                    #{(currentPage - 1) * PAGE_SIZE + index + 1}
                  </span>
                </div>

                <h3>{getResourceName(resource)}</h3>
                <p className="events-card-type">{resource?.type || "Other"}</p>

                {resource?.description && (
                  <p className="resources-card-description">{resource.description}</p>
                )}

                <div className="events-card-details">
                  <p>
                    <span>Quantity</span>
                    <strong>
                      {Number(resource?.quantity ?? 0).toLocaleString("en-IN")}
                    </strong>
                  </p>

                  <p>
                    <span>Unit cost</span>
                    <strong>{formatMoney(resource?.unit_cost)}</strong>
                  </p>

                  <p>
                    <span>Availability</span>
                    <strong>{status}</strong>
                  </p>
                </div>

                {canManage && (
                  <div className="events-card-actions">
                    <button
                      type="button"
                      className="events-secondary-button"
                      onClick={() => openEditForm(resource)}
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      className="events-danger-button"
                      onClick={() => handleDelete(resource)}
                      disabled={deletingId === id}
                    >
                      {deletingId === id ? "Deleting..." : "Delete"}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {!loading && filteredResources.length > 0 && (
        <div className="resources-pagination">
          <span>
            Showing {(currentPage - 1) * PAGE_SIZE + 1}–
            {Math.min(currentPage * PAGE_SIZE, filteredResources.length)} of{" "}
            {filteredResources.length} resource(s)
          </span>

          <div>
            <button
              type="button"
              className="events-secondary-button"
              onClick={() => setPage(currentPage - 1)}
              disabled={currentPage <= 1}
            >
              Previous
            </button>

            <span>
              {currentPage} / {totalPages}
            </span>

            <button
              type="button"
              className="events-secondary-button"
              onClick={() => setPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* -------------------- Add / edit modal -------------------- */}

      {showForm && (
        <div
          className="events-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForm();
          }}
        >
          <section
            className="events-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="resources-form-title"
          >
            <div className="events-modal-heading">
              <div>
                <p className="events-eyebrow">
                  {editingId !== null ? "UPDATE INVENTORY" : "NEW INVENTORY ITEM"}
                </p>
                <h2 id="resources-form-title">
                  {editingId !== null ? "Edit resource" : "Add a new resource"}
                </h2>
              </div>

              <button
                type="button"
                className="events-modal-close"
                onClick={closeForm}
                disabled={saving}
                aria-label="Close resource form"
              >
                ×
              </button>
            </div>

            <form className="events-form" onSubmit={handleSubmit}>
              <label>
                Resource name
                <input
                  type="text"
                  value={form.name}
                  onChange={(event) => updateField("name", event.target.value)}
                  placeholder="e.g. Wireless microphone"
                  maxLength={150}
                  required
                />
              </label>

              <label>
                Resource type
                <select
                  value={form.type}
                  onChange={(event) => updateField("type", event.target.value)}
                  required
                >
                  {RESOURCE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Total quantity
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.quantity}
                  onChange={(event) => updateField("quantity", event.target.value)}
                  placeholder="Enter total quantity"
                  required
                />
              </label>

              <label>
                Unit cost (₹)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.unit_cost}
                  onChange={(event) => updateField("unit_cost", event.target.value)}
                  placeholder="Enter cost per unit"
                  required
                />
              </label>

              <label>
                Availability status
                <select
                  value={form.availability_status}
                  onChange={(event) =>
                    updateField("availability_status", event.target.value)
                  }
                  required
                >
                  {AVAILABILITY_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>

              <label className="resources-field-wide">
                Description
                <textarea
                  value={form.description}
                  onChange={(event) => updateField("description", event.target.value)}
                  placeholder="Enter a short description (optional)"
                  rows={3}
                  maxLength={1000}
                />
              </label>

              {formError && (
                <p className="events-inline-error" role="alert">
                  {formError}
                </p>
              )}

              <div className="events-form-actions">
                <button
                  type="button"
                  className="events-secondary-button"
                  onClick={() => {
                    setForm({ ...EMPTY_FORM });
                    setFormError("");
                  }}
                  disabled={saving}
                >
                  Clear fields
                </button>

                <button
                  type="button"
                  className="events-secondary-button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="events-primary-button"
                  disabled={saving}
                >
                  {saving
                    ? "Saving..."
                    : editingId !== null
                      ? "Save changes"
                      : "Save resource"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}