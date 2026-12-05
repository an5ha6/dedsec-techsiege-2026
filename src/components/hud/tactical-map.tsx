"use client";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { CLOSED, DEPOTS, LOCALITIES, MAP_CENTER, type Depot } from "@/lib/domain";
import { fallbackRoute, pointAlong, roadRoute, type LatLng } from "@/lib/route";
import type { Band, Cluster, Triaged } from "@/lib/triage";

export const BAND_COLOR: Record<Band, string> = {
  critical: "#EF4444",
  high: "#F59E0B",
  medium: "#a16207",
  low: "#52525b",
};

// Keyless OSM tiles, darkened in CSS (.hud-tiles). CARTO basemaps now watermark keyless requests.
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export type Tiles = "loading" | "online" | "offline";

export interface CrewRoute {
  id: string;
  depot: Depot;
  to: LatLng;
  etaMin: number;
}

/** Demo-compressed drive: the crew covers the whole route in this many ms on screen. */
const DRIVE_MS = 24_000;

interface LiveRoute {
  path: LatLng[];
  line: Leaflet.Polyline;
  crew: Leaflet.Marker;
  start: number;
  etaMin: number;
  shown: string;
  depot: Depot;
}

interface Props {
  items: Triaged[];
  clusters: Cluster[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  focus: { lat: number; lng: number; zoom: number; nonce: number } | null;
  pingId: string | null;
  onTiles?: (t: Tiles) => void;
  routes: CrewRoute[];
}

export function TacticalMap({ items, clusters, selectedId, onSelect, focus, pingId, onTiles, routes }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const ctx = useRef<{
    L: typeof Leaflet;
    map: Leaflet.Map;
    items: Leaflet.LayerGroup;
    clusters: Leaflet.LayerGroup;
    labels: Leaflet.LayerGroup;
    routes: Leaflet.LayerGroup;
    svg: Leaflet.Renderer;
  } | null>(null);
  const live = useRef(new Map<string, LiveRoute>());
  const [ready, setReady] = useState(false);
  const onSelectRef = useRef(onSelect);
  const onTilesRef = useRef(onTiles);
  useEffect(() => {
    onSelectRef.current = onSelect;
    onTilesRef.current = onTiles;
  });

  useEffect(() => {
    let cancelled = false;
    let map: Leaflet.Map | undefined;
    import("leaflet").then(({ default: L }) => {
      if (cancelled || !el.current) return;
      map = L.map(el.current, { center: MAP_CENTER, zoom: 13, zoomControl: false, preferCanvas: true, attributionControl: true });
      L.control.zoom({ position: "bottomleft" }).addTo(map);

      // Tiles are optional: the grid backdrop + locality labels carry the map offline.
      const report = (t: Tiles) => onTilesRef.current?.(t);
      if (navigator.onLine) {
        let errors = 0;
        const tiles = L.tileLayer(TILE_URL, {
          maxZoom: 19,
          className: "hud-tiles",
          attribution: "© OpenStreetMap contributors",
        });
        const fail = () => {
          map?.removeLayer(tiles);
          report("offline");
        };
        const timer = setTimeout(fail, 4000); // no first tile in 4 s = venue Wi-Fi is down
        tiles.on("tileload", () => {
          clearTimeout(timer);
          report("online");
        });
        tiles.on("tileerror", () => {
          if (++errors >= 4) {
            clearTimeout(timer);
            fail();
          }
        });
        tiles.addTo(map);
      } else report("offline");

      for (const d of DEPOTS)
        L.marker([d.lat, d.lng], {
          interactive: false,
          zIndexOffset: -100,
          icon: L.divIcon({ className: "", html: `<div class="depot-pin"><i></i>${d.name.replace(/ (Depot|Yard|Station|Sub-Depot)$/, "").toUpperCase()}</div>`, iconSize: [0, 0], iconAnchor: [5, 5] }),
        }).addTo(map);

      // Far zoom: show only localities with open cases so badges do not crowd the basemap labels.
      const zoomClass = () => el.current?.classList.toggle("z-far", map!.getZoom() <= 12);
      map.on("zoomend", () => {
        zoomClass();
        declutter(el.current);
      });
      map.on("resize", () => declutter(el.current));
      zoomClass();

      ctx.current = {
        L,
        map,
        labels: L.layerGroup().addTo(map),
        routes: L.layerGroup().addTo(map),
        items: L.layerGroup().addTo(map),
        clusters: L.layerGroup().addTo(map),
        svg: L.svg({ padding: 0.5 }),
      };
      setReady(true);
    });
    const routesNow = live.current;
    return () => {
      cancelled = true;
      map?.remove();
      ctx.current = null;
      routesNow.clear();
    };
  }, []);

  // Locality badges with open-case counts.
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    c.labels.clearLayers();
    const open = new Map<string, { n: number; crit: boolean }>();
    for (const it of items) {
      if (CLOSED.includes(it.status)) continue;
      const o = open.get(it.locality) ?? { n: 0, crit: false };
      o.n++;
      o.crit ||= it.band === "critical";
      open.set(it.locality, o);
    }
    for (const l of LOCALITIES) {
      const o = open.get(l.name);
      const cls = o ? (o.crit ? "loc-badge hot" : "loc-badge") : "loc-badge quiet";
      c.L.marker([l.lat, l.lng], {
        interactive: false,
        zIndexOffset: -200,
        icon: c.L.divIcon({ className: "", html: `<div class="${cls}">${l.name}${o ? `<b>${o.n}</b>` : ""}</div>`, iconSize: [0, 0], iconAnchor: [-8, 22] }),
      }).addTo(c.labels);
    }
    const raf = requestAnimationFrame(() => declutter(el.current));
    return () => cancelAnimationFrame(raf);
  }, [items, ready]);

  // Crew routes: draw new ones instantly with the local path, upgrade to the road route when it arrives.
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    const want = new Map(routes.map((r) => [r.id, r]));
    for (const [id, lr] of live.current)
      if (!want.has(id)) {
        lr.line.remove();
        lr.crew.remove();
        live.current.delete(id);
      }
    for (const r of routes) {
      if (live.current.has(r.id)) continue;
      const from: LatLng = [r.depot.lat, r.depot.lng];
      const path = fallbackRoute(from, r.to);
      const line = c.L.polyline(path, { renderer: c.svg, className: "route-line", color: "#F59E0B", weight: 2.5, opacity: 0.95, dashArray: "6 6", interactive: false }).addTo(c.routes);
      const crew = c.L.marker(from, {
        interactive: false,
        zIndexOffset: 500,
        icon: c.L.divIcon({ className: "", html: `<div class="crew-unit"><i></i><span></span></div>`, iconSize: [0, 0], iconAnchor: [6, 6] }),
      }).addTo(c.routes);
      live.current.set(r.id, { path, line, crew, start: performance.now(), etaMin: r.etaMin, shown: "", depot: r.depot });
      void roadRoute(from, r.to).then((road) => {
        const lr = live.current.get(r.id);
        if (!road || !lr) return;
        lr.path = road;
        lr.line.setLatLngs(road);
      });
    }
  }, [routes, ready]);

  // Move crew units along their routes.
  useEffect(() => {
    let raf = 0;
    const step = () => {
      const t = performance.now();
      for (const lr of live.current.values()) {
        const f = Math.min(1, (t - lr.start) / DRIVE_MS);
        lr.crew.setLatLng(pointAlong(lr.path, f));
        const text = f >= 1 ? `${lr.depot.id} CREW · ON SCENE` : `${lr.depot.id} CREW · ${lr.depot.name} · ETA ${Math.max(1, Math.ceil(lr.etaMin * (1 - f)))} min`;
        if (text !== lr.shown) {
          const span = lr.crew.getElement()?.querySelector("span");
          if (span) {
            span.textContent = text;
            lr.shown = text;
          }
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    c.items.clearLayers();
    // draw low first so critical sits on top
    for (const it of [...items].reverse()) {
      const sel = it.id === selectedId;
      const m = c.L.circleMarker([it.lat, it.lng], {
        radius: sel ? 9 : it.band === "critical" ? 6 : 4.5,
        color: sel ? "#ffffff" : BAND_COLOR[it.band],
        weight: sel ? 2 : 1,
        fillColor: BAND_COLOR[it.band],
        fillOpacity: it.status === "resolved" ? 0.15 : 0.75,
        dashArray: it.status === "dispatched" ? "2 2" : undefined,
      });
      m.bindTooltip(`${it.id} · ${it.score} · ${it.title}`, { className: "hud-tip", direction: "top" });
      m.on("click", () => onSelectRef.current(it.id));
      m.addTo(c.items);
    }
  }, [items, selectedId, ready]);

  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    c.clusters.clearLayers();
    for (const k of clusters) {
      if (k.count < 3) continue;
      c.L.circle([k.lat, k.lng], {
        radius: 120 + k.count * 25,
        color: k.maxScore >= 75 ? "#EF4444" : "#F59E0B",
        weight: 1,
        dashArray: "3 4",
        fillOpacity: 0.04,
        interactive: false,
      }).addTo(c.clusters);
    }
  }, [clusters, ready]);

  useEffect(() => {
    if (focus && ctx.current) ctx.current.map.flyTo([focus.lat, focus.lng], focus.zoom, { duration: 0.8 });
  }, [focus, ready]);

  useEffect(() => {
    const c = ctx.current;
    const it = pingId ? items.find((i) => i.id === pingId) : undefined;
    if (!c || !it) return;
    const ring = c.L.marker([it.lat, it.lng], {
      interactive: false,
      icon: c.L.divIcon({
        className: "",
        html: `<div class="ping-ring" style="width:36px;height:36px;border-radius:50%;border:2px solid #F59E0B"></div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      }),
    }).addTo(c.map);
    const t = setTimeout(() => ring.remove(), 7000);
    return () => {
      clearTimeout(t);
      ring.remove();
    };
    // ping once per new id, not on every item refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pingId, ready]);

  return <div ref={el} className="hud-grid absolute inset-0" />;
}

/**
 * Hide map labels that would overlap a more important one: critical localities first, then by open
 * cases, then depots (which keep their diamond and drop the name), then quiet localities.
 */
function declutter(root: HTMLElement | null) {
  if (!root) return;
  const nodes = [...root.querySelectorAll<HTMLElement>(".loc-badge, .depot-pin")];
  nodes.forEach((n) => n.classList.remove("clash"));
  const rank = (n: HTMLElement) => (n.classList.contains("hot") ? 0 : n.classList.contains("depot-pin") ? 2 : n.classList.contains("quiet") ? 3 : 1);
  const count = (n: HTMLElement) => Number(n.querySelector("b")?.textContent ?? 0);
  const placed: DOMRect[] = [];
  for (const n of nodes.sort((a, b) => rank(a) - rank(b) || count(b) - count(a))) {
    const r = n.getBoundingClientRect();
    if (!r.width) continue;
    if (placed.some((p) => r.left < p.right + 3 && r.right > p.left - 3 && r.top < p.bottom + 2 && r.bottom > p.top - 2)) n.classList.add("clash");
    else placed.push(r);
  }
}
