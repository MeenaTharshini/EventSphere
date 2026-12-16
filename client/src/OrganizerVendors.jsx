
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getVendors,
  createAdminVendor,
  approveVendor,
  rejectVendor,
} from "./api";
import "./OrganizerVendors.css";

const FILTERS = ["All", "Pending", "Approved", "Rejected"];

const CATEGORIES = [
  "Catering",
  "Photography",
  "Videography",
  "Decoration",
  "Entertainment",
  "音響",
  "Lighting",
  "Venue",
  "Transportation",
  "Security",
  "Other",
];

const EMPTY_FORM = {
  business_name: "",
  category: "Catering",
  contact_person: "",
  email: "",
  phone: "",
  description: "",
  city: "",
  state: "",
  country: "",
  address: "",
  services: "",
  price_from: "",
  website: "",
};

function getArray(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;

  for (const key of ["vendors", "profiles", "items"]) {
    if (Array.isArray(data?.[key])) return data[key];
    if (Array.isArray(data?.data?.[key])) return data.data[key];
  }

  return [];
}

function idOf(v) {
  const id = v?.id ?? v?._id ?? v?.vendor_id ?? v?.profile_id;
  return id == null ? "" : String(id);
}

function nameOf(v) {
  return v?.business_name ?? v?.businessName ?? v?.name ?? "Unnamed business";
}

function categoryOf(v) {
  return v?.category ?? v?.service_category ?? "Other";
}

function statusOf(v) {
  const s = String(
    v?.status ?? v?.approval_status ?? v?.profile_status ?? "Pending"
  ).toLowerCase();

  if (["approved", "accepted", "active"].includes(s)) return "Approved";
  if (["rejected", "declined"].includes(s)) return "Rejected";

  return "Pending";
}

function locationOf(v) {
  return [v?.city, v?.state, v?.country]
    .filter(Boolean)
    .join(", ") || "Location not provided";
}

function servicesOf(v) {
  const raw = v?.services_offered ?? v?.services ?? [];

  return Array.isArray(raw)
    ? raw.filter(Boolean)
    : typeof raw === "string"
      ? raw.split(",").map((x) => x.trim()).filter(Boolean)
      : [];
}

function money(value) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) {
    return "Not provided";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

function errorText(err, fallback) {
  const detail = err?.response?.data?.detail;

  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }

  if (Array.isArray(detail)) {
    return detail
      .map((item) => item.msg || "Invalid input")
      .join(", ");
  }

  return err?.message || fallback;
}

function initials(value) {
  return String(value || "V")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

export default function OrganizerVendors() {
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState("");
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");

  const [selected, setSelected] = useState(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  // -------------------------------------------------------
  // LOAD VENDORS
  // -------------------------------------------------------

  const loadVendors = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await getVendors({ limit: 100 });
      setVendors(getArray(response));
    } catch (err) {
      setError(
        errorText(
          err,
          "Unable to load vendors. Check the backend and vendor API."
        )
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVendors();
  }, [loadVendors]);

  // -------------------------------------------------------
  // STATISTICS
  // -------------------------------------------------------

  const counts = useMemo(() => {
    return vendors.reduce(
      (acc, vendor) => {
        acc.All += 1;
        acc[statusOf(vendor)] += 1;
        return acc;
      },
      {
        All: 0,
        Pending: 0,
        Approved: 0,
        Rejected: 0,
      }
    );
  }, [vendors]);

  // -------------------------------------------------------
  // SEARCH AND FILTER
  // -------------------------------------------------------

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();

    return vendors.filter((v) => {
      const searchable = [
        nameOf(v),
        categoryOf(v),
        v?.contact_person,
        v?.contactPerson,
        v?.email,
        v?.business_email,
        locationOf(v),
      ]
        .join(" ")
        .toLowerCase();

      return (
        (!q || searchable.includes(q)) &&
        (filter === "All" || statusOf(v) === filter)
      );
    });
  }, [vendors, search, filter]);

  // -------------------------------------------------------
  // FORM HANDLING
  // -------------------------------------------------------

  function updateForm(field, value) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function openAddModal() {
    setForm(EMPTY_FORM);
    setError("");
    setSuccess("");
    setShowAddModal(true);
  }

  function closeAddModal() {
    if (saving) return;

    setShowAddModal(false);
    setForm(EMPTY_FORM);
  }

  // -------------------------------------------------------
  // CREATE VENDOR
  // -------------------------------------------------------

  async function handleAddVendor(event) {
    event.preventDefault();

    setError("");
    setSuccess("");

    const payload = {
      business_name: form.business_name.trim(),
      category: form.category,
      contact_person: form.contact_person.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),

      description: form.description.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      country: form.country.trim(),
      address: form.address.trim(),

      services: form.services
        .split(",")
        .map((service) => service.trim())
        .filter(Boolean),

      price_from:
        form.price_from.trim() === ""
          ? null
          : Number(form.price_from),

      website: form.website.trim(),
    };

    if (
      !payload.business_name ||
      !payload.contact_person ||
      !payload.email ||
      !payload.phone
    ) {
      setError("Please fill in all required fields.");
      return;
    }

    if (
      payload.price_from !== null &&
      (!Number.isFinite(payload.price_from) || payload.price_from < 0)
    ) {
      setError("Please enter a valid starting price.");
      return;
    }

    setSaving(true);

    try {
      await createAdminVendor(payload);

      setShowAddModal(false);
      setForm(EMPTY_FORM);

      setSuccess(
        `${payload.business_name} has been added successfully.`
      );

      await loadVendors();
    } catch (err) {
      setError(
        errorText(
          err,
          "Unable to add vendor. Please check the details and try again."
        )
      );
    } finally {
      setSaving(false);
    }
  }

  // -------------------------------------------------------
  // APPROVE / REJECT VENDOR
  // -------------------------------------------------------

  async function decide(vendor, decision) {
    const vendorId = idOf(vendor);

    if (!vendorId) {
      setError("This vendor profile has no ID and cannot be updated.");
      return;
    }

    const approved = decision === "approve";

    if (
      !window.confirm(
        `${approved ? "Approve" : "Reject"} "${nameOf(vendor)}"’s vendor profile?`
      )
    ) {
      return;
    }

    setActionId(vendorId);
    setError("");
    setSuccess("");

    try {
      if (approved) {
        await approveVendor(vendorId);
      } else {
        await rejectVendor(vendorId);
      }

      setSuccess(
        `${nameOf(vendor)} has been ${
          approved ? "approved" : "rejected"
        }.`
      );

      setSelected((current) =>
        current && idOf(current) === vendorId
          ? {
              ...current,
              status: approved ? "Approved" : "Rejected",
            }
          : current
      );

      await loadVendors();
    } catch (err) {
      setError(
        errorText(
          err,
          `Unable to ${decision} this vendor. Please try again.`
        )
      );
    } finally {
      setActionId("");
    }
  }

  // -------------------------------------------------------
  // RENDER
  // -------------------------------------------------------

  return (
    <section className="organizer-vendors-page">

      {/* HEADER */}

      <header className="organizer-vendors-header">
        <div>
          <p className="organizer-vendors-eyebrow">
            VENDOR MANAGEMENT
          </p>

          <h2>Vendors</h2>

          <p>
            Review vendor applications, add vendors, and manage
            your event partners.
          </p>
        </div>

        <div className="ov-header-actions">
          <button
            className="ov-add-button"
            type="button"
            onClick={openAddModal}
          >
            <span>＋</span>
            Add Vendor
          </button>

          <button
            className="ov-secondary-button"
            type="button"
            onClick={loadVendors}
            disabled={loading}
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </header>

      {/* ALERTS */}

      {error && (
        <div className="ov-alert ov-alert-error" role="alert">
          <span>{error}</span>

          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError("")}
          >
            ×
          </button>
        </div>
      )}

      {success && (
        <div className="ov-alert ov-alert-success" role="status">
          <span>{success}</span>

          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setSuccess("")}
          >
            ×
          </button>
        </div>
      )}

      {/* STATISTICS */}

      <div className="ov-stats-grid">
        {FILTERS.map((item) => (
          <button
            key={item}
            type="button"
            className={`ov-stat-card ${
              filter === item ? "is-active" : ""
            }`}
            onClick={() => setFilter(item)}
          >
            <span className="ov-stat-label">
              {item === "All" ? "All vendors" : item}
            </span>

            <strong>{counts[item]}</strong>

            <i className={`ov-stat-dot ov-dot-${item.toLowerCase()}`} />
          </button>
        ))}
      </div>

      {/* SEARCH */}

      <section className="ov-toolbar">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search business, category, contact, or location..."
          aria-label="Search vendors"
        />

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filter vendors"
        >
          {FILTERS.map((item) => (
            <option key={item} value={item}>
              {item === "All" ? "All statuses" : item}
            </option>
          ))}
        </select>
      </section>

      {/* VENDOR LIST */}

      {loading ? (
        <div className="ov-empty">
          Loading vendor profiles...
        </div>
      ) : visible.length === 0 ? (
        <div className="ov-empty">
          <div className="ov-empty-mark">V</div>

          <h3>No vendors found</h3>

          <p>
            {vendors.length === 0
              ? "Add a vendor using the Add Vendor button or wait for businesses to submit their profiles."
              : "Try changing your search or status filter."}
          </p>
        </div>
      ) : (
        <div className="ov-vendor-grid">
          {visible.map((vendor, index) => {
            const vendorId = idOf(vendor) || `vendor-${index}`;
            const name = nameOf(vendor);
            const status = statusOf(vendor);
            const services = servicesOf(vendor);

            return (
              <article className="ov-vendor-card" key={vendorId}>

                <div className="ov-vendor-card-top">
                  <div className="ov-vendor-avatar">
                    {initials(name)}
                  </div>

                  <span
                    className={`ov-status ov-status-${status.toLowerCase()}`}
                  >
                    {status}
                  </span>
                </div>

                <h3>{name}</h3>

                <p className="ov-vendor-category">
                  {categoryOf(vendor)}
                </p>

                <div className="ov-vendor-details">
                  <p>
                    <span>Contact person</span>
                    <strong>
                      {vendor?.contact_person ??
                        vendor?.contactPerson ??
                        "Not provided"}
                    </strong>
                  </p>

                  <p>
                    <span>Location</span>
                    <strong>{locationOf(vendor)}</strong>
                  </p>

                  <p>
                    <span>Starting price</span>
                    <strong>
                      {money(
                        vendor?.price_from ??
                          vendor?.starting_price ??
                          vendor?.startingPrice
                      )}
                    </strong>
                  </p>

                  <p>
                    <span>Services</span>
                    <strong>
                      {services.length
                        ? services.slice(0, 2).join(", ") +
                          (services.length > 2
                            ? ` +${services.length - 2}`
                            : "")
                        : "Not provided"}
                    </strong>
                  </p>
                </div>

                <div className="ov-card-actions">
                  <button
                    type="button"
                    className="ov-secondary-button"
                    onClick={() => setSelected(vendor)}
                  >
                    Review profile
                  </button>

                  {status === "Pending" && (
                    <>
                      <button
                        type="button"
                        className="ov-approve-button"
                        onClick={() => decide(vendor, "approve")}
                        disabled={actionId === idOf(vendor)}
                      >
                        {actionId === idOf(vendor)
                          ? "Working..."
                          : "Approve"}
                      </button>

                      <button
                        type="button"
                        className="ov-reject-button"
                        onClick={() => decide(vendor, "reject")}
                        disabled={actionId === idOf(vendor)}
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ADD VENDOR MODAL */}

      {showAddModal && (
        <div
          className="ov-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              closeAddModal();
            }
          }}
        >
          <section
            className="ov-modal ov-add-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ov-add-title"
          >
            <div className="ov-modal-heading">
              <div>
                <p className="organizer-vendors-eyebrow">
                  VENDOR MANAGEMENT
                </p>

                <h2 id="ov-add-title">Add New Vendor</h2>

                <p className="ov-modal-description">
                  Enter the business details to add a vendor
                  directly to the approved vendor directory.
                </p>
              </div>

              <button
                type="button"
                className="ov-modal-close"
                aria-label="Close add vendor form"
                onClick={closeAddModal}
                disabled={saving}
              >
                ×
              </button>
            </div>

            <form onSubmit={handleAddVendor}>

              <div className="ov-form-grid">

                <div className="ov-form-field">
                  <label htmlFor="ov-business-name">
                    Business Name <span>*</span>
                  </label>

                  <input
                    id="ov-business-name"
                    type="text"
                    value={form.business_name}
                    onChange={(e) =>
                      updateForm("business_name", e.target.value)
                    }
                    placeholder="Enter business name"
                    maxLength={150}
                    required
                  />
                </div>

                <div className="ov-form-field">
                  <label htmlFor="ov-category">
                    Category <span>*</span>
                  </label>

                  <select
                    id="ov-category"
                    value={form.category}
                    onChange={(e) =>
                      updateForm("category", e.target.value)
                    }
                    required
                  >
                    {CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category === "音響" ? "Audio / Sound" : category}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="ov-form-field">
                  <label htmlFor="ov-contact-person">
                    Contact Person <span>*</span>
                  </label>

                  <input
                    id="ov-contact-person"
                    type="text"
                    value={form.contact_person}
                    onChange={(e) =>
                      updateForm("contact_person", e.target.value)
                    }
                    placeholder="Enter contact person"
                    maxLength={100}
                    required
                  />
                </div>

                <div className="ov-form-field">
                  <label htmlFor="ov-email">
                    Email Address <span>*</span>
                  </label>

                  <input
                    id="ov-email"
                    type="email"
                    value={form.email}
                    onChange={(e) =>
                      updateForm("email", e.target.value)
                    }
                    placeholder="business@example.com"
                    maxLength={254}
                    required
                  />
                </div>

                <div className="ov-form-field">
                  <label htmlFor="ov-phone">
                    Phone Number <span>*</span>
                  </label>

                  <input
                    id="ov-phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) =>
                      updateForm("phone", e.target.value)
                    }
                    placeholder="+91 9876543210"
                    maxLength={20}
                    required
                  />
                </div>

                <div className="ov-form-field">
                  <label htmlFor="ov-price">
                    Starting Price (₹)
                  </label>

                  <input
                    id="ov-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.price_from}
                    onChange={(e) =>
                      updateForm("price_from", e.target.value)
                    }
                    placeholder="Enter starting price"
                  />
                </div>

                <div className="ov-form-field">
                  <label htmlFor="ov-city">City</label>

                  <input
                    id="ov-city"
                    type="text"
                    value={form.city}
                    onChange={(e) =>
                      updateForm("city", e.target.value)
                    }
                    placeholder="City"
                    maxLength={100}
                  />
                </div>

                <div className="ov-form-field">
                  <label htmlFor="ov-state">State</label>

                  <input
                    id="ov-state"
                    type="text"
                    value={form.state}
                    onChange={(e) =>
                      updateForm("state", e.target.value)
                    }
                    placeholder="State"
                    maxLength={100}
                  />
                </div>

                <div className="ov-form-field">
                  <label htmlFor="ov-country">Country</label>

                  <input
                    id="ov-country"
                    type="text"
                    value={form.country}
                    onChange={(e) =>
                      updateForm("country", e.target.value)
                    }
                    placeholder="Country"
                    maxLength={100}
                  />
                </div>

                <div className="ov-form-field">
                  <label htmlFor="ov-website">Website</label>

                  <input
                    id="ov-website"
                    type="text"
                    value={form.website}
                    onChange={(e) =>
                      updateForm("website", e.target.value)
                    }
                    placeholder="www.example.com"
                    maxLength={300}
                  />
                </div>

                <div className="ov-form-field ov-form-full">
                  <label htmlFor="ov-address">
                    Business Address
                  </label>

                  <textarea
                    id="ov-address"
                    value={form.address}
                    onChange={(e) =>
                      updateForm("address", e.target.value)
                    }
                    placeholder="Enter complete business address"
                    maxLength={300}
                    rows={2}
                  />
                </div>

                <div className="ov-form-field ov-form-full">
                  <label htmlFor="ov-services">
                    Services Offered
                  </label>

                  <input
                    id="ov-services"
                    type="text"
                    value={form.services}
                    onChange={(e) =>
                      updateForm("services", e.target.value)
                    }
                    placeholder="Photography, Wedding shoots, Editing"
                  />

                  <small>
                    Separate multiple services using commas.
                  </small>
                </div>

                <div className="ov-form-field ov-form-full">
                  <label htmlFor="ov-description">
                    Business Description
                  </label>

                  <textarea
                    id="ov-description"
                    value={form.description}
                    onChange={(e) =>
                      updateForm("description", e.target.value)
                    }
                    placeholder="Describe the business and its services..."
                    maxLength={2000}
                    rows={4}
                  />
                </div>

              </div>

              <div className="ov-admin-status-note">
                <span>✓</span>

                <div>
                  <strong>Admin-added vendor</strong>
                  <p>
                    This vendor will be added with Approved status
                    and will be available in the vendor directory.
                  </p>
                </div>
              </div>

              <div className="ov-modal-actions">
                <button
                  type="button"
                  className="ov-secondary-button"
                  onClick={closeAddModal}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="ov-approve-button"
                  disabled={saving}
                >
                  {saving ? "Adding Vendor..." : "Add Vendor"}
                </button>
              </div>

            </form>
          </section>
        </div>
      )}

      {/* VENDOR DETAILS MODAL */}

      {selected && (
        <div
          className="ov-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setSelected(null);
            }
          }}
        >
          <section
            className="ov-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ov-modal-title"
          >
            <div className="ov-modal-heading">
              <div>
                <p className="organizer-vendors-eyebrow">
                  VENDOR PROFILE
                </p>

                <h2 id="ov-modal-title">
                  {nameOf(selected)}
                </h2>
              </div>

              <button
                type="button"
                className="ov-modal-close"
                aria-label="Close vendor details"
                onClick={() => setSelected(null)}
              >
                ×
              </button>
            </div>

            <div className="ov-profile-status-row">
              <span>Profile status</span>

              <span
                className={`ov-status ov-status-${statusOf(selected).toLowerCase()}`}
              >
                {statusOf(selected)}
              </span>
            </div>

            <div className="ov-profile-grid">
              <div>
                <span>Category</span>
                <strong>{categoryOf(selected)}</strong>
              </div>

              <div>
                <span>Contact person</span>
                <strong>
                  {selected?.contact_person ??
                    selected?.contactPerson ??
                    "Not provided"}
                </strong>
              </div>

              <div>
                <span>Business email</span>
                <strong>
                  {selected?.email ??
                    selected?.business_email ??
                    "Not provided"}
                </strong>
              </div>

              <div>
                <span>Phone number</span>
                <strong>
                  {selected?.phone ??
                    selected?.phone_number ??
                    "Not provided"}
                </strong>
              </div>

              <div>
                <span>Location</span>
                <strong>{locationOf(selected)}</strong>
              </div>

              <div>
                <span>Starting price</span>
                <strong>
                  {money(
                    selected?.price_from ??
                      selected?.starting_price ??
                      selected?.startingPrice
                  )}
                </strong>
              </div>

              <div className="ov-profile-full">
                <span>Website</span>

                {selected?.website ? (
                  <a
                    href={selected.website}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {selected.website}
                  </a>
                ) : (
                  <strong>Not provided</strong>
                )}
              </div>

              <div className="ov-profile-full">
                <span>Business address</span>

                <strong>
                  {selected?.address ?? "Not provided"}
                </strong>
              </div>

              <div className="ov-profile-full">
                <span>Business description</span>

                <p>
                  {selected?.description ??
                    selected?.business_description ??
                    "No description provided."}
                </p>
              </div>

              <div className="ov-profile-full">
                <span>Services offered</span>

                <div className="ov-service-chips">
                  {servicesOf(selected).length ? (
                    servicesOf(selected).map((service, i) => (
                      <span key={`${service}-${i}`}>
                        {service}
                      </span>
                    ))
                  ) : (
                    <strong>Not provided</strong>
                  )}
                </div>
              </div>
            </div>

            <div className="ov-modal-actions">
              <button
                type="button"
                className="ov-secondary-button"
                onClick={() => setSelected(null)}
              >
                Close
              </button>

              {statusOf(selected) === "Pending" && (
                <>
                  <button
                    type="button"
                    className="ov-reject-button"
                    onClick={() => decide(selected, "reject")}
                    disabled={actionId === idOf(selected)}
                  >
                    Reject application
                  </button>

                  <button
                    type="button"
                    className="ov-approve-button"
                    onClick={() => decide(selected, "approve")}
                    disabled={actionId === idOf(selected)}
                  >
                    {actionId === idOf(selected)
                      ? "Working..."
                      : "Approve vendor"}
                  </button>
                </>
              )}
            </div>
          </section>
        </div>
      )}

    </section>
  );
}
