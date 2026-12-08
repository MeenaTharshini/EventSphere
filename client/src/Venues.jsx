import { useCallback, useEffect, useMemo, useState } from "react";

import { getVenues, createVenue, updateVenue, deleteVenue } from "./api";

import "./Venues.css";

/* -------------------- Constants -------------------- */

const EMPTY_FORM = {
  name: "",
  address: "",
  city: "",
  state: "",
  country: "",
  postal_code: "",
  capacity: "0",
  cost_per_day: "0",
};

const TEXT_FIELDS = [
  { name: "address", label: "Street address", maxLength: 250 },
  { name: "city", label: "City", maxLength: 100 },
  { name: "state", label: "State", maxLength: 100 },
  { name: "country", label: "Country", maxLength: 100 },
  { name: "postal_code", label: "PIN / Postal code", maxLength: 20 },
];

/* -------------------- Helpers -------------------- */

function getRecords(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.venues)) return data.venues;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.data?.venues)) return data.data.venues;
  if (Array.isArray(data?.data?.items)) return data.data.items;
  return [];
}

function getId(venue) {
  const id = venue?.id ?? venue?._id ?? venue?.venue_id;

  return id == null ? "" : String(id);
}

function getName(venue) {
  return venue?.name || venue?.venue_name || "Unnamed venue";
}

function getLocation(venue) {
  const parts = [venue?.city, venue?.state, venue?.country]
    .map((part) => String(part || "").trim())
    .filter(Boolean);

  return parts.join(", ") || venue?.address || "Not specified";
}

function isBooked(venue) {
  return (
    String(venue?.availability || venue?.availability_status || "")
      .trim()
      .toLowerCase() === "booked"
  );
}

function formatMoney(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function formatNumber(value) {
  return (Number(value) || 0).toLocaleString("en-IN");
}

/* -------------------- Component -------------------- */

export default function Venues({ user }) {
  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");

  const [search, setSearch] = useState("");
  const [availabilityFilter, setAvailabilityFilter] = useState("All");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });

  const role = String(user?.role ?? user?.user?.role ?? "")
    .trim()
    .toLowerCase();

  const canManage = ["admin", "administrator", "organizer"].includes(role);

  /* -------------------- Load Data -------------------- */

  const loadVenues = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    setError("");

    try {
      const data = await getVenues();
      setVenues(getRecords(data));
    } catch (err) {
      setLoadFailed(true);
      setError(err?.message || "Unable to load venues.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVenues();
  }, [loadVenues]);

  /* -------------------- Derived Data -------------------- */

  const visibleVenues = useMemo(() => {
    const query = search.trim().toLowerCase();

    return venues.filter((venue) => {
      const matchesSearch =
        !query ||
        [
          getName(venue),
          venue?.address,
          venue?.city,
          venue?.state,
          venue?.country,
          venue?.postal_code,
        ].some((value) =>
          String(value ?? "").toLowerCase().includes(query)
        );

      const status = isBooked(venue) ? "Booked" : "Available";

      return (
        matchesSearch &&
        (availabilityFilter === "All" || availabilityFilter === status)
      );
    });
  }, [venues, search, availabilityFilter]);

  const bookedCount = venues.filter(isBooked).length;

  const totalCapacity = venues.reduce(
    (total, venue) => total + (Number(venue?.capacity) || 0),
    0
  );

  const stats = [
    { label: "Total venues", value: venues.length },
    { label: "Available venues", value: venues.length - bookedCount },
    { label: "Booked venues", value: bookedCount },
    { label: "Total capacity", value: totalCapacity },
  ];

  /* -------------------- Form Helpers -------------------- */

  function updateField(event) {
    const { name, value } = event.target;

    setForm((previous) => ({ ...previous, [name]: value }));
    setFormError("");
  }

  function openCreateForm() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setFormError("");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEditForm(venue) {
    const venueId = getId(venue);

    if (!venueId) {
      setError("This venue has no valid ID and cannot be edited.");
      return;
    }

    setEditingId(venueId);
    setForm({
      name: venue.name ?? venue.venue_name ?? "",
      address: venue.address ?? "",
      city: venue.city ?? "",
      state: venue.state ?? "",
      country: venue.country ?? "",
      postal_code: String(venue.postal_code ?? ""),
      capacity: String(venue.capacity ?? 0),
      cost_per_day: String(venue.cost_per_day ?? 0),
    });
    setFormError("");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function resetForm() {
    setShowForm(false);
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setFormError("");
  }

  function closeForm() {
    if (!saving) resetForm();
  }

  /* -------------------- Create / Update -------------------- */

  async function handleSubmit(event) {
    event.preventDefault();

    if (!canManage || saving) return;

    const capacity = Number(form.capacity);
    const cost = Number(form.cost_per_day);

    if (!form.name.trim()) {
      setFormError("Please enter a venue name.");
      return;
    }

    if (
      form.capacity.trim() === "" ||
      !Number.isInteger(capacity) ||
      capacity < 0
    ) {
      setFormError("Capacity must be a non-negative whole number.");
      return;
    }

    if (
      form.cost_per_day.trim() === "" ||
      !Number.isFinite(cost) ||
      cost < 0
    ) {
      setFormError("Cost per day must be a valid non-negative amount.");
      return;
    }

    const payload = {
      name: form.name.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      country: form.country.trim(),
      postal_code: form.postal_code.trim(),
      capacity,
      cost_per_day: cost,
    };

    setSaving(true);
    setFormError("");

    try {
      if (editingId) {
        await updateVenue(editingId, payload);
      } else {
        await createVenue(payload);
      }

      setSuccess(
        editingId
          ? "Venue updated successfully."
          : "Venue added successfully."
      );
      resetForm();
      await loadVenues();
    } catch (err) {
      setFormError(err?.message || "Unable to save venue.");
    } finally {
      setSaving(false);
    }
  }

  /* -------------------- Delete -------------------- */

  async function handleDelete(venue) {
    if (!canManage) return;

    const venueId = getId(venue);

    if (!venueId) {
      setError("This venue has no valid ID and cannot be deleted.");
      return;
    }

    if (
      !window.confirm(`Delete "${getName(venue)}"? This cannot be undone.`)
    ) {
      return;
    }

    setError("");
    setSuccess("");
    setDeletingId(venueId);

    try {
      await deleteVenue(venueId);
      setSuccess("Venue deleted successfully.");
      await loadVenues();
    } catch (err) {
      setError(err?.message || "Unable to delete venue.");
    } finally {
      setDeletingId(null);
    }
  }

  /* -------------------- Render -------------------- */

  return (
    <section className="venues-page">
      <header className="venues-page-header">
        <div>
          <p className="venues-eyebrow">VENUE MANAGEMENT</p>
          <h2>Venues</h2>
          <p className="venues-subtitle">
            Manage event venues, locations, capacity, and availability.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            className="venues-primary-button"
            onClick={openCreateForm}
          >
            + Add venue
          </button>
        )}
      </header>

      {error && (
        <div className="venues-alert venues-alert-error" role="alert">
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

      {success && (
        <div className="venues-alert venues-alert-success" role="status">
          <span>{success}</span>
          <button
            type="button"
            onClick={() => setSuccess("")}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      <section className="venues-stat-grid" aria-label="Venue statistics">
        {stats.map((stat) => (
          <article className="venues-stat" key={stat.label}>
            <span>{stat.label}</span>
            <strong>
              {loading || loadFailed ? "—" : formatNumber(stat.value)}
            </strong>
          </article>
        ))}
      </section>

      <section className="venues-toolbar">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search venues by name or location..."
          aria-label="Search venues"
        />

        <select
          value={availabilityFilter}
          onChange={(event) => setAvailabilityFilter(event.target.value)}
          aria-label="Filter venues by availability"
        >
          <option value="All">All venues</option>
          <option value="Available">Available</option>
          <option value="Booked">Booked</option>
        </select>

        <button
          type="button"
          className="venues-secondary-button"
          onClick={loadVenues}
          disabled={loading}
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </section>

      {/* -------------------- Venue Cards -------------------- */}

      {loading ? (
        <div className="venues-empty">Loading venues...</div>
      ) : loadFailed ? (
        <div className="venues-empty">
          <h3>Venues could not be loaded</h3>
          <p>Check that the backend is running, then select Refresh.</p>
        </div>
      ) : visibleVenues.length === 0 ? (
        <div className="venues-empty">
          <h3>No venues found</h3>
          <p>
            {venues.length === 0
              ? "Add your first venue to get started."
              : "Try changing your search or availability filter."}
          </p>

          {canManage && venues.length === 0 && (
            <button
              type="button"
              className="venues-primary-button"
              onClick={openCreateForm}
            >
              Add your first venue
            </button>
          )}
        </div>
      ) : (
        <div className="venues-grid">
          {visibleVenues.map((venue, index) => {
            const venueId = getId(venue);
            const booked = isBooked(venue);

            return (
              <article
                className="venues-card"
                key={venueId || `venue-${index}`}
              >
                <div className="venues-card-top">
                  <span
                    className={`venues-status ${
                      booked ? "is-booked" : "is-available"
                    }`}
                  >
                    {booked ? "Booked" : "Available"}
                  </span>
                </div>

                <h3>{getName(venue)}</h3>
                <p className="venues-card-location">{getLocation(venue)}</p>

                <div className="venues-card-details">
                  <p>
                    <span>Address</span>
                    <strong>{venue.address || "Not specified"}</strong>
                  </p>
                  <p>
                    <span>PIN / Postal code</span>
                    <strong>{venue.postal_code || "—"}</strong>
                  </p>
                  <p>
                    <span>Capacity</span>
                    <strong>{formatNumber(venue.capacity)} guests</strong>
                  </p>
                  <p>
                    <span>Cost per day</span>
                    <strong>{formatMoney(venue.cost_per_day)}</strong>
                  </p>
                </div>

                {canManage && (
                  <div className="venues-card-actions">
                    <button
                      type="button"
                      className="venues-secondary-button"
                      onClick={() => openEditForm(venue)}
                      disabled={!venueId}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="venues-danger-button"
                      onClick={() => handleDelete(venue)}
                      disabled={!venueId || deletingId === venueId}
                    >
                      {deletingId === venueId ? "Deleting..." : "Delete"}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* -------------------- Create / Edit Modal -------------------- */}

      {showForm && canManage && (
        <div
          className="venues-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForm();
          }}
        >
          <section
            className="venues-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="venues-form-title"
          >
            <div className="venues-modal-heading">
              <div>
                <p className="venues-eyebrow">
                  {editingId ? "UPDATE DETAILS" : "NEW VENUE"}
                </p>
                <h2 id="venues-form-title">
                  {editingId ? "Edit venue" : "Add a venue"}
                </h2>
              </div>

              <button
                type="button"
                className="venues-modal-close"
                onClick={closeForm}
                disabled={saving}
                aria-label="Close venue form"
              >
                ×
              </button>
            </div>

            <form className="venues-form" onSubmit={handleSubmit}>
              <label>
                Venue name
                <input
                  name="name"
                  value={form.name}
                  onChange={updateField}
                  placeholder="e.g. Grand Convention Hall"
                  maxLength={150}
                  required
                />
              </label>

              {TEXT_FIELDS.map((field) => (
                <label key={field.name}>
                  {field.label}
                  <input
                    name={field.name}
                    value={form[field.name]}
                    onChange={updateField}
                    maxLength={field.maxLength}
                  />
                </label>
              ))}

              <label>
                Guest capacity
                <input
                  type="number"
                  name="capacity"
                  min="0"
                  step="1"
                  value={form.capacity}
                  onChange={updateField}
                  required
                />
              </label>

              <label>
                Cost per day (₹)
                <input
                  type="number"
                  name="cost_per_day"
                  min="0"
                  step="0.01"
                  value={form.cost_per_day}
                  onChange={updateField}
                  required
                />
              </label>

              {formError && (
                <p className="venues-form-error" role="alert">
                  {formError}
                </p>
              )}

              <div className="venues-form-actions">
                <button
                  type="button"
                  className="venues-secondary-button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="venues-primary-button"
                  disabled={saving}
                >
                  {saving
                    ? "Saving..."
                    : editingId
                      ? "Save changes"
                      : "Add venue"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}