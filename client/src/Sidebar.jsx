
import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import "./Sidebar.css";

// =========================================================
// ORGANIZER NAVIGATION
// =========================================================

const organizerNavigationItems = [
  { label: "Dashboard", icon: "◈", href: "#overview" },
  { label: "Notifications", icon: "bell", href: "#notifications" },
  { label: "Events", icon: "▦", href: "#events" },
  { label: "Attendance", icon: "✓", href: "#attendance" },
  { label: "Budget", icon: "₹", href: "#budget" },
  { label: "Reports", icon: "▤", href: "#reports" },
  { label: "Vendors", icon: "♙", href: "#vendors" },
  { label: "Sponsorships", icon: "▣", href: "#sponsorships" },
  { label: "Venues", icon: "⌖", href: "#venues" },
  { label: "Resources", icon: "◇", href: "#resources" },
  {
  label: "Resource Optimization",
  icon: "⟡",
  href: "#resource-optimization",
},
{
  label: "System Testing",
  icon: "✓",
  href: "#system-testing",
},
{ label: "Forecasting", icon: "⧖", href: "#forecasting" },
  { label: "Scheduling", icon: "◷", href: "#scheduling" },
];

// =========================================================
// ADMIN NAVIGATION
// =========================================================

const adminNavigationItems = [
  ...organizerNavigationItems,
  {
    label: "Approvals",
    icon: "✓",
    href: "#approvals",
  },
];

// =========================================================
// VENDOR NAVIGATION
// =========================================================

const vendorNavigationItems = [
  { label: "Dashboard", icon: "◈", href: "#overview" },
  { label: "Notifications", icon: "bell", href: "#notifications" },
  { label: "My Profile", icon: "♙", href: "#profile" },
  { label: "Services", icon: "◇", href: "#services" },
];

// =========================================================
// ATTENDEE NAVIGATION
// =========================================================

const attendeeNavigationItems = [
  { label: "Dashboard", icon: "◈", href: "#overview" },
  { label: "Notifications", icon: "bell", href: "#notifications" },
  { label: "My Tickets", icon: "▦", href: "#tickets" },
  { label: "Events", icon: "◷", href: "#events" },
];

// =========================================================
// ROLE HELPERS
// =========================================================

function getUserRole(user) {
  return String(
    user?.activeRole ||
      user?.role ||
      user?.user_role ||
      user?.user?.role ||
      "Attendee"
  )
    .trim()
    .toLowerCase();
}

function getNavigationItems(role) {
  switch (role) {
    case "vendor":
      return vendorNavigationItems;

    case "attendee":
      return attendeeNavigationItems;

    case "admin":
    case "administrator":
      return adminNavigationItems;

    case "organizer":
    default:
      return organizerNavigationItems;
  }
}

// =========================================================
// SIDEBAR COMPONENT
// =========================================================

export default function Sidebar({
  user,
  onLogout,
  onNavigate,
  activePage = "Dashboard",
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  const menuButtonRef = useRef(null);
  const sidebarRef = useRef(null);

  // =======================================================
  // USER INFORMATION
  // =======================================================

  const userName =
    user?.name ||
    user?.full_name ||
    user?.username ||
    user?.user?.name ||
    "User";

  const userRole =
    user?.activeRole ||
    user?.role ||
    user?.user_role ||
    user?.user?.role ||
    "Attendee";

  const initial =
    String(userName).trim().charAt(0).toUpperCase() || "U";

  const role = getUserRole(user);
  const navigationItems = getNavigationItems(role);

  // =======================================================
  // RESPONSIVE SCREEN HANDLING
  // =======================================================

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 900px)");

    const updateScreen = () => {
      setIsMobile(mediaQuery.matches);
      setMobileOpen(false);
    };

    updateScreen();

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener("change", updateScreen);
    } else {
      mediaQuery.addListener(updateScreen);
    }

    return () => {
      if (mediaQuery.removeEventListener) {
        mediaQuery.removeEventListener("change", updateScreen);
      } else {
        mediaQuery.removeListener(updateScreen);
      }
    };
  }, []);

  // =======================================================
  // MOBILE KEYBOARD HANDLING
  // =======================================================

  useEffect(() => {
    if (!mobileOpen || !isMobile) return;

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleEscape);

    const firstLink = sidebarRef.current?.querySelector(
      ".es-sidebar-nav a, .es-brand"
    );

    firstLink?.focus();

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [mobileOpen, isMobile]);

  // =======================================================
  // SIDEBAR TOGGLE
  // =======================================================

  function toggleSidebar() {
    if (isMobile) {
      setMobileOpen((previous) => !previous);
    } else {
      setCollapsed((previous) => !previous);
    }
  }

  // =======================================================
  // CLOSE MOBILE SIDEBAR
  // =======================================================

  function closeMobileSidebar() {
    if (isMobile) {
      setMobileOpen(false);
    }
  }

  // =======================================================
  // NAVIGATION
  // =======================================================

  function handleNavigation(event, item) {
    event.preventDefault();

    if (item.soon) return;

    if (typeof onNavigate === "function") {
      onNavigate(item.label);
    }

    closeMobileSidebar();
  }

  function handleBrandClick(event) {
    event.preventDefault();

    if (typeof onNavigate === "function") {
      onNavigate("Dashboard");
    }

    closeMobileSidebar();
  }

  // =======================================================
  // NAVIGATION ICON RENDERER
  // =======================================================

  function renderNavigationIcon(icon) {
    if (icon === "bell") {
      return <Bell size={19} strokeWidth={1.8} />;
    }

    return icon;
  }

  // =======================================================
  // SIDEBAR CLASSES
  // =======================================================

  const sidebarClass = [
    "es-sidebar",
    collapsed && !isMobile ? "es-sidebar-collapsed" : "",
    mobileOpen && isMobile ? "es-sidebar-mobile-open" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const toggleLabel = isMobile
    ? mobileOpen
      ? "Close navigation menu"
      : "Open navigation menu"
    : collapsed
      ? "Expand sidebar"
      : "Collapse sidebar";

  // =======================================================
  // RENDER
  // =======================================================

  return (
    <>
      {/* Mobile menu button */}

      {isMobile && (
        <button
          ref={menuButtonRef}
          type="button"
          className="es-mobile-menu-button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={mobileOpen}
          aria-controls="eventsphere-sidebar"
          hidden={mobileOpen}
        >
          <span aria-hidden="true">☰</span>
        </button>
      )}

      {/* Mobile overlay */}

      {isMobile && mobileOpen && (
        <button
          type="button"
          className="es-sidebar-overlay"
          aria-label="Close navigation menu"
          onClick={closeMobileSidebar}
        />
      )}

      {/* Sidebar */}

      <aside
        ref={sidebarRef}
        id="eventsphere-sidebar"
        className={sidebarClass}
        aria-label="EventSphere sidebar"
        aria-hidden={isMobile && !mobileOpen}
        inert={isMobile && !mobileOpen}
      >
        {/* Header */}

        <div className="es-sidebar-header">
          <a
            className="es-brand"
            href="#overview"
            onClick={handleBrandClick}
            title="EventSphere"
            tabIndex={isMobile && !mobileOpen ? -1 : 0}
          >
            <span className="es-brand-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect
                  x="3"
                  y="5"
                  width="18"
                  height="16"
                  rx="2"
                />

                <path d="M16 3v4M8 3v4M3 10h18M9 15l2 2 4-4" />
              </svg>
            </span>

            <span className="es-brand-name">
              EventSphere
            </span>
          </a>

          <button
            type="button"
            className="es-sidebar-toggle"
            onClick={toggleSidebar}
            aria-label={toggleLabel}
            aria-expanded={isMobile ? mobileOpen : !collapsed}
            title={toggleLabel}
          >
            <span aria-hidden="true">
              {isMobile && mobileOpen
                ? "×"
                : collapsed && !isMobile
                  ? "☰"
                  : "‹"}
            </span>
          </button>
        </div>

        {/* Navigation caption */}

        <p className="es-sidebar-caption">
          WORKSPACE
        </p>

        {/* Navigation */}

        <nav
          className="es-sidebar-nav"
          aria-label="Main navigation"
        >
          {navigationItems.map((item) => {
            const isActive = item.label === activePage;

            if (item.soon) {
              return (
                <div
                  key={item.label}
                  className="es-sidebar-link es-sidebar-disabled"
                  title={`${item.label} feature coming later`}
                  aria-disabled="true"
                >
                  <span className="es-nav-icon" aria-hidden="true">
                    {renderNavigationIcon(item.icon)}
                  </span>

                  <span className="es-nav-label">
                    {item.label}
                  </span>

                  <span className="es-nav-soon">
                    Later
                  </span>
                </div>
              );
            }

            return (
              <a
                key={item.label}
                className={`es-sidebar-link ${
                  isActive ? "es-sidebar-active" : ""
                }`}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                onClick={(event) =>
                  handleNavigation(event, item)
                }
                title={
                  collapsed && !isMobile
                    ? item.label
                    : undefined
                }
                tabIndex={isMobile && !mobileOpen ? -1 : 0}
              >
                <span className="es-nav-icon" aria-hidden="true">
                  {renderNavigationIcon(item.icon)}
                </span>

                <span className="es-nav-label">
                  {item.label}
                </span>
              </a>
            );
          })}
        </nav>

        {/* User information and logout */}

        <div className="es-sidebar-bottom">
          <div
            className="es-sidebar-user"
            title={`${userName} — ${userRole}`}
          >
            <span className="es-user-avatar">
              {initial}
            </span>

            <span className="es-user-details">
              <strong>{userName}</strong>
              <small>{userRole}</small>
            </span>
          </div>

          <button
            type="button"
            className="es-sidebar-logout"
            onClick={onLogout}
            title={
              collapsed && !isMobile
                ? "Log out"
                : undefined
            }
          >
            <span className="es-logout-icon" aria-hidden="true">
              ↪
            </span>

            <span className="es-logout-label">
              Log out
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}
