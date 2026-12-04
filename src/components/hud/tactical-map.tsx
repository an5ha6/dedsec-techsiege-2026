"use client";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { LOCALITIES, MAP_CENTER } from "@/lib/domain";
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

interface Props {
  items: Triaged[];
  clusters: Cluster[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  focus: { lat: number; lng: number; zoom: number; nonce: number } | null;
  pingId: string | null;
  onTiles?: (t: Tiles) => void;
}

export function TacticalMap({ items, clusters, selectedId, onSelect, focus, pingId, onTiles }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const ctx = useRef<{ L: typeof Leaflet; map: Leaflet.Map; items: Leaflet.LayerGroup; clusters: Leaflet.LayerGroup } | null>(null);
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

      for (const l of LOCALITIES)
        L.marker([l.lat, l.lng], {
          interactive: false,
          icon: L.divIcon({ className: "", html: `<div class="loc-label">${l.name}</div>`, iconSize: [0, 0], iconAnchor: [-6, 6] }),
        }).addTo(map);

      ctx.current = { L, map, items: L.layerGroup().addTo(map), clusters: L.layerGroup().addTo(map) };
      setReady(true);
    });
    return () => {
      cancelled = true;
      map?.remove();
      ctx.current = null;
    };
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
