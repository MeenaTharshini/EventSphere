import { useRef, useState } from "react";

import ResourcesInventory from "./ResourcesInventory";
import ResourceOptimization from "./ResourceOptimization";

import "./Events.css"; // shared look: header, buttons, cards, modal, form
import "./Resources.css";

const TABS = [
  {
    id: "inventory",
    label: "Inventory management",
    description: "Manage and maintain your event resources.",
  },
  {
    id: "optimization",
    label: "Resource optimization",
    description: "Analyze utilization, availability, and allocation.",
  },
];

export default function Resources({ user }) {
  const [activeTab, setActiveTab] = useState(TABS[0].id);
  const tabRefs = useRef({});

  function selectTab(id) {
    setActiveTab(id);
    tabRefs.current[id]?.focus();
  }

  // Arrow keys, Home and End move between tabs.
  function handleKeyDown(event, index) {
    const last = TABS.length - 1;
    let nextIndex = null;

    if (event.key === "ArrowRight") nextIndex = index === last ? 0 : index + 1;
    if (event.key === "ArrowLeft") nextIndex = index === 0 ? last : index - 1;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = last;

    if (nextIndex === null) return;

    event.preventDefault();
    selectTab(TABS[nextIndex].id);
  }

  return (
    <section className="events-page unified-resources-page">
      <header className="events-page-header">
        <div>
          <p className="events-eyebrow">EVENT RESOURCE MANAGEMENT</p>
          <h2>Resources &amp; Optimization</h2>
          <p>
            Manage your event inventory, monitor utilization, and find
            scheduling conflicts and better resource allocation.
          </p>
        </div>
      </header>

      <div
        className="unified-resources-tabs"
        role="tablist"
        aria-label="Resource management sections"
      >
        {TABS.map((tab, index) => {
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[tab.id] = node;
              }}
              id={`resources-tab-${tab.id}`}
              type="button"
              role="tab"
              className={`unified-resources-tab ${isActive ? "active" : ""}`}
              aria-selected={isActive}
              aria-controls="resources-tabpanel"
              tabIndex={isActive ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              <strong>{tab.label}</strong>
              <small>{tab.description}</small>
            </button>
          );
        })}
      </div>

      <div
        id="resources-tabpanel"
        className="unified-resources-content"
        role="tabpanel"
        aria-labelledby={`resources-tab-${activeTab}`}
      >
        {activeTab === "inventory" ? (
          <ResourcesInventory user={user} />
        ) : (
          <ResourceOptimization />
        )}
      </div>
    </section>
  );
}