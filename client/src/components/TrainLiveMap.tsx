'use client';

import React, { useMemo } from 'react';
import { ExternalLink, Gauge, MapPin, Navigation } from 'lucide-react';
import type { TrainStopPoint } from '@/lib/types';

export interface MapTrainMarker {
  id: string;
  trainNumber: string;
  trainName: string;
  lat: number;
  lng: number;
  heading: number;
  speedKmph: number;
  delayMinutes?: number;
  stage?: string;
  stopTimeline: TrainStopPoint[];
}

interface TrainLiveMapProps {
  mode: 'india' | 'corridor';
  trains: MapTrainMarker[];
  selectedId?: string;
  onSelectTrain?: (id: string) => void;
  height?: number;
}

// Simplified recognizable India outline in [lat, lng] coordinates
const INDIA_OUTLINE: Array<[number, number]> = [
  [35.4, 74.5], [34.5, 76.2], [32.8, 79.0], [31.1, 78.6], [29.8, 80.5],
  [28.5, 81.2], [27.5, 84.5], [26.8, 88.2], [27.9, 89.2], [27.7, 92.2],
  [28.2, 94.8], [26.8, 95.8], [24.2, 94.5], [22.1, 92.8], [23.8, 91.2],
  [22.4, 89.0], [21.6, 87.2], [19.8, 85.8], [17.7, 83.3], [15.5, 80.1],
  [13.1, 80.3], [10.3, 79.9], [8.1, 77.5], [9.9, 76.2], [12.9, 74.8],
  [15.4, 73.8], [18.9, 72.8], [21.1, 72.6], [20.9, 70.4], [22.5, 69.0],
  [23.8, 68.5], [25.1, 70.6], [27.0, 70.3], [29.5, 73.8], [32.3, 74.5],
  [34.1, 73.9], [35.4, 74.5],
];

function createProjector(bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number }, width: number, height: number, pad = 28) {
  const spanLng = Math.max(0.5, bounds.maxLng - bounds.minLng);
  const spanLat = Math.max(0.5, bounds.maxLat - bounds.minLat);
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const scale = Math.min(innerW / spanLng, innerH / spanLat);
  const offsetX = pad + (innerW - spanLng * scale) / 2;
  const offsetY = pad + (innerH - spanLat * scale) / 2;

  return (lat: number, lng: number) => ({
    x: offsetX + (lng - bounds.minLng) * scale,
    y: offsetY + (bounds.maxLat - lat) * scale,
  });
}

export function TrainLiveMap({
  mode,
  trains,
  selectedId,
  onSelectTrain,
  height = 280,
}: TrainLiveMapProps) {
  const width = 560;
  const activeTrain = trains.find((t) => t.id === selectedId) || trains[0];

  const { project, outlinePath, gridLines } = useMemo(() => {
    let bounds = { minLat: 7.5, maxLat: 36.0, minLng: 68.0, maxLng: 96.5 };

    if (mode === 'corridor' && activeTrain && activeTrain.stopTimeline.length >= 2) {
      const lats = activeTrain.stopTimeline.map((s) => s.lat).concat(activeTrain.lat);
      const lngs = activeTrain.stopTimeline.map((s) => s.lng).concat(activeTrain.lng);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs);
      const padLat = Math.max(0.45, (maxLat - minLat) * 0.25);
      const padLng = Math.max(0.45, (maxLng - minLng) * 0.25);
      bounds = {
        minLat: minLat - padLat,
        maxLat: maxLat + padLat,
        minLng: minLng - padLng,
        maxLng: maxLng + padLng,
      };
    }

    const proj = createProjector(bounds, width, height, mode === 'india' ? 18 : 34);
    const poly =
      mode === 'india'
        ? INDIA_OUTLINE.map(([lat, lng], i) => {
            const p = proj(lat, lng);
            return `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }).join(' ') + ' Z'
        : '';

    const grids: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    for (let i = 1; i <= 4; i += 1) {
      grids.push({ x1: 0, y1: (height / 5) * i, x2: width, y2: (height / 5) * i });
      grids.push({ x1: (width / 5) * i, y1: 0, x2: (width / 5) * i, y2: height });
    }

    return { project: proj, outlinePath: poly, gridLines: grids };
  }, [mode, activeTrain, height]);

  const osmUrl = activeTrain
    ? `https://www.openstreetmap.org/?mlat=${activeTrain.lat}&mlon=${activeTrain.lng}#map=10/${activeTrain.lat}/${activeTrain.lng}`
    : null;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          <span className="font-semibold text-slate-100">
            {mode === 'india' ? 'Live India Rail Radar' : `${activeTrain?.trainNumber || ''} Live GPS Location`}
          </span>
        </div>
        {activeTrain && (
          <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-slate-300">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 text-teal-400" />
              {activeTrain.lat.toFixed(4)}°N, {activeTrain.lng.toFixed(4)}°E
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <Gauge className="h-3 w-3" />
              {activeTrain.speedKmph} km/h
            </span>
            {osmUrl && (
              <a
                href={osmUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-teal-300 hover:text-teal-200 underline"
              >
                Map <ExternalLink className="h-2.5 w-2.5" />
              </a>
            )}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block w-full select-none"
        style={{ height }}
        role="img"
        aria-label="Live train GPS map"
      >
        {/* Subtle radar grid */}
        {gridLines.map((g, idx) => (
          <line
            key={idx}
            x1={g.x1}
            y1={g.y1}
            x2={g.x2}
            y2={g.y2}
            stroke="#1e293b"
            strokeWidth={1}
          />
        ))}

        {/* India outline in radar mode */}
        {outlinePath && (
          <path
            d={outlinePath}
            fill="#0f172a"
            stroke="#334155"
            strokeWidth={1.5}
          />
        )}

        {/* Draw route polylines */}
        {trains.map((t) => {
          const isSelected = activeTrain?.id === t.id;
          if (mode === 'india' && !isSelected && trains.length > 10) {
            // Subtle route tracks for background fleet
            const first = t.stopTimeline[0];
            const last = t.stopTimeline[t.stopTimeline.length - 1];
            if (!first || !last) return null;
            const p1 = project(first.lat, first.lng);
            const p2 = project(last.lat, last.lng);
            return (
              <line
                key={`bg-${t.id}`}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke="#1e3a4c"
                strokeWidth={1}
                strokeDasharray="3 4"
              />
            );
          }

          if (t.stopTimeline.length < 2) return null;
          const fullD = t.stopTimeline
            .map((s, i) => {
              const p = project(s.lat, s.lng);
              return `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
            })
            .join(' ');

          const passedStops = t.stopTimeline.filter((s) => s.status === 'PASSED');
          const curPt = project(t.lat, t.lng);
          const doneD =
            passedStops.length > 0
              ? passedStops
                  .map((s, i) => {
                    const p = project(s.lat, s.lng);
                    return `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                  })
                  .join(' ') + ` L${curPt.x.toFixed(1)},${curPt.y.toFixed(1)}`
              : '';

          return (
            <g key={`route-${t.id}`}>
              <path
                d={fullD}
                fill="none"
                stroke={isSelected ? '#334155' : '#1e293b'}
                strokeWidth={isSelected ? 3 : 1.5}
                strokeDasharray="6 5"
              />
              {doneD && (
                <path
                  d={doneD}
                  fill="none"
                  stroke="#14b8a6"
                  strokeWidth={isSelected ? 3.5 : 2}
                  strokeLinecap="round"
                />
              )}
              {isSelected &&
                t.stopTimeline.map((stop, idx) => {
                  const pt = project(stop.lat, stop.lng);
                  const isEnd = idx === 0 || idx === t.stopTimeline.length - 1;
                  const fill =
                    stop.status === 'PASSED'
                      ? '#14b8a6'
                      : stop.status === 'CURRENT'
                      ? '#34d399'
                      : '#64748b';
                  return (
                    <g key={stop.code}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isEnd ? 5.5 : 4}
                        fill={fill}
                        stroke="#0f172a"
                        strokeWidth={1.5}
                      />
                      <text
                        x={pt.x + 8}
                        y={pt.y + 3}
                        fontSize={mode === 'corridor' ? 10.5 : 9}
                        fontFamily="monospace"
                        fontWeight={isEnd ? 'bold' : 'normal'}
                        fill={stop.status === 'UPCOMING' ? '#94a3b8' : '#e2e8f0'}
                      >
                        {stop.code}
                      </text>
                    </g>
                  );
                })}
            </g>
          );
        })}

        {/* Draw moving train markers */}
        {trains.map((t) => {
          const isSelected = activeTrain?.id === t.id;
          const pt = project(t.lat, t.lng);
          const color = (t.delayMinutes || 0) > 0 ? '#f59e0b' : '#2dd4bf';

          return (
            <g
              key={`marker-${t.id}`}
              transform={`translate(${pt.x}, ${pt.y})`}
              onClick={() => onSelectTrain?.(t.id)}
              style={{ cursor: onSelectTrain ? 'pointer' : 'default' }}
            >
              {isSelected && (
                <circle r={14} fill={color} opacity={0.2}>
                  <animate attributeName="r" values="9;18;9" dur="2s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.35;0.05;0.35" dur="2s" repeatCount="indefinite" />
                </circle>
              )}
              <circle
                r={isSelected ? 7.5 : 4.5}
                fill={color}
                stroke="#0f172a"
                strokeWidth={1.8}
              />
              {isSelected && (
                <g transform={`rotate(${t.heading})`}>
                  <path d="M0,-12 L4,-6 L-4,-6 Z" fill="#f8fafc" />
                </g>
              )}
              {isSelected && (
                <g transform="translate(12, -10)">
                  <rect
                    x={0}
                    y={-12}
                    width={54}
                    height={16}
                    rx={4}
                    fill="#0f172a"
                    stroke={color}
                    strokeWidth={1}
                  />
                  <text
                    x={6}
                    y={-1}
                    fontSize={9}
                    fontFamily="monospace"
                    fontWeight="bold"
                    fill="#f8fafc"
                  >
                    {t.trainNumber}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {activeTrain && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/90 px-3 py-1.5 text-[10px] text-slate-300">
          <span className="inline-flex items-center gap-1">
            <Navigation className="h-3 w-3 text-teal-400" />
            Heading {activeTrain.heading}° · {activeTrain.stopTimeline.length} stops
          </span>
          <span className="text-slate-400">Simulated GPS feed · Real station coordinates</span>
        </div>
      )}
    </div>
  );
}
