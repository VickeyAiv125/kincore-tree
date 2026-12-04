export function migrationCoordinates(latitude, longitude) {
    if ([latitude, longitude].some(value =>
        !['number', 'string'].includes(typeof value) || String(value).trim() === ''
    )) return null;

    const lat = Number(latitude);
    const lng = Number(longitude);
    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
        ? [lat, lng]
        : null;
}

export function migrationMapFeatures(points) {
    return points.flatMap(point => {
        const from = migrationCoordinates(point.from_lat, point.from_lng);
        const to = migrationCoordinates(point.to_lat, point.to_lng);
        return from || to ? [{ point, from, to }] : [];
    });
}
