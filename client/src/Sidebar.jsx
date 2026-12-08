
import { useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard,
  Bell,
  CalendarDays,
  ClipboardCheck,
  Wallet,
  FileText,
  Users,
  Handshake,
  MapPin,
  Package,
  Sparkles,
  TrendingUp,
  CalendarClock,
  FlaskConical,
  ShieldCheck,
  Ticket,
  UserRound,
  Briefcase,
  LogOut,
  ChevronLeft,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";

import "./Sidebar.css";

/* =========================================================
   NAVIGATION CONFIGURATION
========================================================= */

const ICONS = {
  dashboard: LayoutDashboard,
  notifications: Bell,
  events: CalendarDays,
  attendance: ClipboardCheck,
  budget: Wallet,
  reports: FileText,
  vendors: Users,
  sponsorships: Handshake,
  venues: MapPin,
  resources: Package,
  optimization: Sparkles,
  forecasting: TrendingUp,
  scheduling: CalendarClock,
  testing: FlaskConical,
  approvals: ShieldCheck,
  tickets: Ticket,
  profile: UserRound,
  services: Briefcase,
};

const createItem = (label, icon, href) => ({
  label,
  icon,
  href,
});

/* Organizer navigation */

const organizerGroups = [
  {
    title: "OVERVIEW",
    items: [
      createItem("Dashboard", "dashboard", "#overview"),
      createItem("Notifications", "notifications", "#notifications"),
    ],
  },
  {
    title: "EVENT MANAGEMENT",
    items: [
      createItem("Events", "events", "#events"),
      createItem("Venues", "venues", "#venues"),
      createItem("Attendance", "attendance", "#attendance"),
      createItem("Scheduling", "scheduling", "#scheduling"),
      
    ],
  },
  {
    title: "FINANCE & PARTNERS",
    items: [
      createItem("Budget", "budget", "#budget"),
      createItem("Sponsorships", "sponsorships", "#sponsorships"),
      createItem("Vendors", "vendors", "#vendors"),
    ],
  },
  {
    title: "RESOURCES",
    items: [
      createItem("Resources", "resources", "#resources"),
      createItem(
        "Resource Optimization",
        "optimization",
        "#resource-optimization"
      ),
    ],
  },
  {
    title: "ANALYTICS & TOOLS",
    items: [
      createItem("Reports", "reports", "#reports"),
      createItem("Forecasting", "forecasting", "#forecasting"),
      createItem("System Testing", "testing", "#system-testing"),
    ],
  },
];

/* Administrator navigation */

const adminGroups = [
  ...organizerGroups,
  {
    title: "ADMINISTRATION",
    items: [
      createItem("Approvals", "approvals", "#approvals"),
    ],
  },
];

/* Vendor navigation */

const vendorGroups = [
  {
    title: "OVERVIEW",
    items: [
      createItem("Dashboard", "dashboard", "#overview"),
      createItem("Notifications", "notifications", "#notifications"),
    ],
  },
  {
    title: "MY BUSINESS",
    items: [
      createItem("My Profile", "profile", "#profile"),
      createItem("Services", "services", "#services"),
    ],
  },
];

/* Attendee navigation */

const attendeeGroups = [
  {
    title: "OVERVIEW",
    items: [
      createItem("Dashboard", "dashboard", "#overview"),
      createItem("Notifications", "notifications", "#notifications"),
    ],
  },
  {
    title: "MY EXPERIENCE",
    items: [
      createItem("My Tickets", "tickets", "#tickets"),
      createItem("Events", "events", "#events"),
    ],
  },
];

/* =========================================================
   ROLE HELPERS
========================================================= */

function getUserRole(user) {
  const role =
    user?.activeRole ||
    user?.role ||
    user?.user_role ||
    user?.user?.role ||
    "Attendee";

  return String(role).trim().toLowerCase();
}

function getNavigationGroups(role) {
  switch (role) {
    case "admin":
    case "administrator":
      return adminGroups;

    case "organizer":
      return organizerGroups;

    case "vendor":
      return vendorGroups;

    case "attendee":
    default:
      return attendeeGroups;
  }
}

function getDisplayName(user) {
  return (
    user?.name ||
    user?.full_name ||
    user?.username ||
    user?.user?.name ||
    "User"
  );
}

function getInitials(name) {
  const words = String(name).trim().split(/\s+/).filter(Boolean);

  if (!words.length) return "U";

  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
}

function getDisplayRole(role) {
  if (!role) return "Attendee";

  return String(role)
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/* =========================================================
   SIDEBAR COMPONENT
========================================================= */

export default function Sidebar({
  user,
  onLogout,
  onNavigate,
  activePage = "Dashboard",
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  const sidebarRef = useRef(null);
  const menuButtonRef = useRef(null);

  /* User information */

  const userName = getDisplayName(user);

  const role = getUserRole(user);

  const userRole = getDisplayRole(
    user?.activeRole ||
    user?.role ||
    user?.user_role ||
    user?.user?.role
  );

  const initials = getInitials(userName);

  /* Role-based navigation */

  const navigationGroups = useMemo(
    () => getNavigationGroups(role),
    [role]
  );

  /* =======================================================
     RESPONSIVE SCREEN DETECTION
  ======================================================= */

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

  /* =======================================================
     MOBILE KEYBOARD ACCESSIBILITY
  ======================================================= */

  useEffect(() => {
    if (!mobileOpen || !isMobile) return;

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        closeMobileSidebar();
      }
    };

    window.addEventListener("keydown", handleEscape);

    const firstLink = sidebarRef.current?.querySelector(
      ".es-sidebar-nav a"
    );

    firstLink?.focus();

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [mobileOpen, isMobile]);

  /* =======================================================
     SIDEBAR ACTIONS
  ======================================================= */

  function toggleSidebar() {
    if (isMobile) {
      setMobileOpen((previous) => !previous);
      return;
    }

    setCollapsed((previous) => !previous);
  }

  function closeMobileSidebar() {
    setMobileOpen(false);

    if (isMobile) {
      requestAnimationFrame(() => {
        menuButtonRef.current?.focus();
      });
    }
  }

  /* =======================================================
     NAVIGATION HANDLERS
  ======================================================= */

  function handleNavigation(event, item) {
    event.preventDefault();

    if (typeof onNavigate === "function") {
      onNavigate(item.label);
    }

    if (isMobile) {
      closeMobileSidebar();
    }
  }

  function handleBrandClick(event) {
    event.preventDefault();

    if (typeof onNavigate === "function") {
      onNavigate("Dashboard");
    }

    if (isMobile) {
      closeMobileSidebar();
    }
  }

  /* =======================================================
     ICON RENDERER
  ======================================================= */

  function renderIcon(iconName, size = 19) {
    const IconComponent = ICONS[iconName] || LayoutDashboard;

    return (
      <IconComponent
        size={size}
        strokeWidth={1.8}
        aria-hidden="true"
      />
    );
  }

  /* =======================================================
     CSS CLASSES
  ======================================================= */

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

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <>
      {/* Mobile menu trigger */}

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
          <Menu size={23} />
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

      {/* Main sidebar */}

      <aside
        ref={sidebarRef}
        id="eventsphere-sidebar"
        className={sidebarClass}
        aria-label="EventSphere navigation"
        aria-hidden={isMobile && !mobileOpen}
        inert={isMobile && !mobileOpen}
      >
        {/* Brand header */}

        <div className="es-sidebar-header">
          <a
            href="#overview"
            className="es-brand"
            onClick={handleBrandClick}
            title="EventSphere Dashboard"
          >
            <span className="es-brand-icon">
              <CalendarDays size={23} strokeWidth={2} />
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
            {isMobile && mobileOpen ? (
              <X size={20} />
            ) : collapsed && !isMobile ? (
              <PanelLeftOpen size={19} />
            ) : (
              <PanelLeftClose size={19} />
            )}
          </button>
        </div>

        {/* Workspace identity */}

        <div className="es-sidebar-workspace">
          <span className="es-workspace-indicator" />

          <span className="es-workspace-name">
            {userRole} Workspace
          </span>
        </div>

        {/* Navigation groups */}

        <nav
          className="es-sidebar-nav"
          aria-label="Main navigation"
        >
          {navigationGroups.map((group) => (
            <div
              className="es-sidebar-group"
              key={group.title}
            >
              <p className="es-sidebar-caption">
                {group.title}
              </p>

              <div className="es-sidebar-group-items">
                {group.items.map((item) => {
                  const isActive = activePage === item.label;

                  return (
                    <a
                      key={item.label}
                      href={item.href}
                      className={[
                        "es-sidebar-link",
                        isActive ? "es-sidebar-active" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      aria-current={
                        isActive ? "page" : undefined
                      }
                      onClick={(event) =>
                        handleNavigation(event, item)
                      }
                      title={
                        collapsed && !isMobile
                          ? item.label
                          : undefined
                      }
                    >
                      <span className="es-nav-icon">
                        {renderIcon(item.icon)}
                      </span>

                      <span className="es-nav-label">
                        {item.label}
                      </span>

                      {isActive && (
                        <span className="es-nav-active-indicator" />
                      )}
                    </a>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom user section */}

        <div className="es-sidebar-bottom">
          <div
            className="es-sidebar-user"
            title={`${userName} — ${userRole}`}
          >
            <span className="es-user-avatar">
              {initials}
            </span>

            <span className="es-user-details">
              <strong>{userName}</strong>
              <small>{userRole}</small>
            </span>
          </div>

          {/* Logout */}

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
            <span className="es-logout-icon">
              <LogOut size={19} />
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
