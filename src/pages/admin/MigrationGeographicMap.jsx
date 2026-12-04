import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { migrationMapFeatures } from './migrationCoordinates';

export default function MigrationGeographicMap({ points, onSelect }) {
    const container = useRef(null);
    const mapRef = useRef(null);
    const layerRef = useRef(null);
    const selectRef = useRef(onSelect);
    const [tileError, setTileError] = useState(false);

    useEffect(() => {
        selectRef.current = onSelect;
    }, [onSelect]);

    useEffect(() => {
        const map = L.map(container.current, { scrollWheelZoom: false }).setView([15, 0], 2);
        mapRef.current = map;
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
            maxZoom: 19
        }).on('tileerror', () => setTileError(true))
            .on('tileload', () => setTileError(false))
            .addTo(map);
        layerRef.current = L.layerGroup().addTo(map);
        const resize = new ResizeObserver(() => map.invalidateSize({ pan: false }));
        resize.observe(container.current);
        return () => {
            resize.disconnect();
            map.remove();
            mapRef.current = null;
            layerRef.current = null;
        };
    }, []);

    useEffect(() => {
        const map = mapRef.current;
        const layers = layerRef.current;
        layers.clearLayers();
        const bounds = L.latLngBounds([]);
        for (const { point, from, to } of migrationMapFeatures(points)) {
            if (from && to) {
                L.polyline([from, to], { color: '#d34a16', weight: 3 })
                    .addTo(layers);
            }
            for (const [position, label, color] of [
                [from, point.from_location || 'Origin', '#1d4ed8'],
                [to, point.to_location || 'Destination', '#c2410c']
            ]) {
                if (!position) continue;
                bounds.extend(position);
                const icon = L.divIcon({
                    className: '',
                    html: `<span style="display:block;width:16px;height:16px;border:2px solid white;border-radius:50%;background:${color};box-shadow:0 1px 4px #333"></span>`,
                    iconSize: [16, 16],
                    iconAnchor: [8, 8],
                    popupAnchor: [0, -8]
                });
                const popup = document.createElement('span');
                popup.textContent = point.title ? `${label} · ${point.title}` : label;
                L.marker(position, { title: label, alt: label, icon })
                    .bindPopup(popup)
                    .on('click', () => selectRef.current?.(point))
                    .addTo(layers);
            }
        }
        if (bounds.isValid()) map.fitBounds(bounds, { padding: [32, 32], maxZoom: 10 });
        else map.setView([15, 0], 2);
    }, [points]);

    return (
        <div className="relative isolate h-full w-full">
            <div ref={container} className="h-full w-full" role="region" aria-label="Geographic migration map" />
            {tileError && (
                <div role="status" className="pointer-events-none absolute inset-x-12 top-2 z-[500] rounded bg-white/95 p-2 text-center text-xs text-gray-800">
                    Map background unavailable. Migration pins and routes still use the saved coordinates.
                </div>
            )}
        </div>
    );
}
