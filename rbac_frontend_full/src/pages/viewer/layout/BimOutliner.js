import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Building2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Folder,
  Globe,
  HelpCircle,
  Layers,
  LayoutGrid,
  Search,
  X,
} from "lucide-react";

// Blender/Bonsai-style outliner for an IFC model's spatial structure:
//   IfcProject/My Project
//     IfcSite/My Site
//       IfcBuilding/My Building
//         IfcBuildingStorey/02          5.1
//           IfcWall/Basic Wall:200mm    👁
// The tree comes from buildIfcSpatialTree (useModelLoader.js). Visibility is
// keyed by element label — the same keys as the rest of the viewer — so eye
// toggles here and the 3D view stay in sync.

const ROW_HEIGHT = 22;
const INDENT = 12;

const TYPE_ICONS = {
  IFCPROJECT: Folder,
  IFCSITE: Globe,
  IFCBUILDING: Building2,
  IFCBUILDINGSTOREY: Layers,
  IFCSPACE: LayoutGrid,
  UNASSIGNED: HelpCircle,
};

const ICON_COLORS = {
  IFCPROJECT: "#6b7280",
  IFCSITE: "#0891b2",
  IFCBUILDING: "#7c3aed",
  IFCBUILDINGSTOREY: "#2563eb",
  IFCSPACE: "#0d9488",
  UNASSIGNED: "#9ca3af",
};

const formatElevation = (v) =>
  Math.abs(v) >= 100 ? String(Math.round(v)) : v.toFixed(1);

// Keep nodes whose name / class matches, plus the ancestors leading to them.
function filterTree(node, q) {
  const text = `${node.typeLabel}/${node.name} #${node.id}`.toLowerCase();
  const self = text.includes(q);
  const children = node.children
    .map((c) => filterTree(c, q))
    .filter(Boolean);
  if (!self && !children.length) return null;
  return { ...node, children: self && !children.length ? node.children : children };
}

// Default expansion: everything down to (not including) the storeys, like
// Bonsai's initial outliner.
function defaultExpanded(tree) {
  const out = new Set();
  const walk = (n) => {
    if (n.isSpatial && n.children.some((c) => c.isSpatial)) {
      out.add(n.id);
      n.children.forEach(walk);
    }
  };
  if (tree) walk(tree);
  return out;
}

function findPath(node, expressID, path = []) {
  if (node.id === expressID) return [...path, node.id];
  for (const c of node.children) {
    const p = findPath(c, expressID, [...path, node.id]);
    if (p) return p;
  }
  return null;
}

export default function BimOutliner({
  tree,
  hiddenNames,
  onSetVisibility,
  selectedExpressID,
  onSelect,
}) {
  const [expanded, setExpanded] = useState(() => defaultExpanded(tree));
  const [query, setQuery] = useState("");
  const selectedRowRef = useRef(null);

  // Reset expansion when a different model's tree arrives.
  useEffect(() => {
    setExpanded(defaultExpanded(tree));
    setQuery("");
  }, [tree]);

  // Picking an element in 3D reveals it in the tree.
  useEffect(() => {
    if (!tree || selectedExpressID == null) return;
    const path = findPath(tree, selectedExpressID);
    if (!path) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      path.slice(0, -1).forEach((id) => next.add(id));
      return next;
    });
  }, [tree, selectedExpressID]);

  useEffect(() => {
    selectedRowRef.current?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
  }, [selectedExpressID, expanded]);

  const q = query.trim().toLowerCase();
  const visibleTree = useMemo(
    () => (tree && q ? filterTree(tree, q) : tree),
    [tree, q],
  );

  const toggleExpand = (id) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (!tree) return null;

  const renderNode = (node, depth) => {
    const hasChildren = node.children.length > 0;
    // While searching, show every matching branch open.
    const isOpen = hasChildren && (q ? true : expanded.has(node.id));
    const labels = node.elementLabels;
    const hiddenCount = labels.reduce(
      (n, l) => n + (hiddenNames?.has(l) ? 1 : 0),
      0,
    );
    const allHidden = labels.length > 0 && hiddenCount === labels.length;
    const someHidden = hiddenCount > 0 && !allHidden;
    const isSelected = node.id === selectedExpressID;
    const Icon = TYPE_ICONS[node.type] || Box;
    const iconColor = ICON_COLORS[node.type] || "#ea580c";
    const canSelect = !!node.label && !node.isSpatial;

    return (
      <React.Fragment key={node.id}>
        <div
          ref={isSelected ? selectedRowRef : null}
          role="treeitem"
          aria-expanded={hasChildren ? isOpen : undefined}
          aria-selected={isSelected}
          onClick={() => {
            if (canSelect) onSelect?.(node.id);
            else if (hasChildren) toggleExpand(node.id);
          }}
          title={`${node.typeLabel}${node.name ? `/${node.name}` : ""}  #${node.id}`}
          style={{
            display: "flex",
            alignItems: "center",
            height: ROW_HEIGHT,
            paddingLeft: 4 + depth * INDENT,
            paddingRight: 4,
            gap: 4,
            cursor: "pointer",
            background: isSelected ? "#dbeafe" : "transparent",
            boxShadow: isSelected ? "inset 2px 0 0 #2563eb" : "none",
            userSelect: "none",
          }}
          onMouseEnter={(e) => {
            if (!isSelected) e.currentTarget.style.background = "#f3f4f6";
          }}
          onMouseLeave={(e) => {
            if (!isSelected) e.currentTarget.style.background = "transparent";
          }}
        >
          <span
            onClick={(e) => {
              e.stopPropagation();
              if (hasChildren) toggleExpand(node.id);
            }}
            style={{
              width: 14,
              display: "flex",
              justifyContent: "center",
              color: "#9ca3af",
              flexShrink: 0,
            }}
          >
            {hasChildren &&
              (isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />)}
          </span>
          <Icon
            size={12}
            style={{ color: iconColor, flexShrink: 0, opacity: allHidden ? 0.4 : 1 }}
          />
          <span
            style={{
              flex: 1,
              minWidth: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              fontSize: 11,
              color: allHidden ? "#c1c7d0" : isSelected ? "#1d4ed8" : "#374151",
              fontStyle: allHidden ? "italic" : "normal",
              fontWeight: isSelected ? 700 : node.isSpatial ? 600 : 400,
            }}
          >
            <span style={{ color: allHidden ? "inherit" : "#6b7280", fontWeight: 400 }}>
              {node.typeLabel}
            </span>
            {node.name ? `/${node.name}` : ""}
          </span>
          {node.elevation != null && (
            <span
              style={{
                fontSize: 10,
                color: "#9ca3af",
                fontVariantNumeric: "tabular-nums",
                flexShrink: 0,
              }}
            >
              {formatElevation(node.elevation)}
            </span>
          )}
          {hasChildren && !q && !isOpen && labels.length > 0 && (
            <span style={{ fontSize: 9.5, color: "#9ca3af", flexShrink: 0 }}>
              {labels.length}
            </span>
          )}
          {labels.length > 0 && (
            <button
              type="button"
              title={allHidden ? "Show" : "Hide"}
              onClick={(e) => {
                e.stopPropagation();
                onSetVisibility?.(labels, allHidden);
              }}
              style={{
                display: "flex",
                alignItems: "center",
                background: "transparent",
                border: "none",
                cursor: "pointer",
                padding: 2,
                flexShrink: 0,
                color: allHidden ? "#9ca3af" : "#6b7280",
                opacity: someHidden ? 0.55 : 1,
              }}
            >
              {allHidden ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
          )}
        </div>
        {isOpen && node.children.map((c) => renderNode(c, depth + 1))}
      </React.Fragment>
    );
  };

  return (
    <div
      style={{
        border: "1px solid #e5e7eb",
        borderRadius: 6,
        overflow: "hidden",
        marginBottom: 10,
        background: "#fff",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "5px 8px",
          borderBottom: "1px solid #f1f5f9",
          background: "#fafafa",
        }}
      >
        <Search size={12} style={{ color: "#9ca3af", flexShrink: 0 }} />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search elements"
          aria-label="Search elements"
          style={{
            flex: 1,
            minWidth: 0,
            border: "none",
            outline: "none",
            background: "transparent",
            fontSize: 11,
            color: "#374151",
          }}
        />
        {query && (
          <button
            type="button"
            title="Clear search"
            onClick={() => setQuery("")}
            style={{
              display: "flex",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: 0,
              color: "#9ca3af",
            }}
          >
            <X size={12} />
          </button>
        )}
      </div>
      <div role="tree" style={{ maxHeight: 420, overflowY: "auto", padding: "2px 0" }}>
        {visibleTree ? (
          renderNode(visibleTree, 0)
        ) : (
          <div style={{ padding: 10, fontSize: 11, color: "#9ca3af" }}>
            No elements match “{query}”.
          </div>
        )}
      </div>
    </div>
  );
}