import { useEffect, useMemo } from 'react'
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Popup,
  useMap,
} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

const STATUS_COLORS = {
  active: '#16a34a',
  dormant: '#d97706',
  hold: '#ea580c',
  inactive: '#dc2626',
  missing: '#64748b',
}

function getStatusColor(status) {
  return STATUS_COLORS[String(status || 'missing').toLowerCase()] ||
    STATUS_COLORS.missing
}

function MapBounds({ outlets }) {
  const map = useMap()

  useEffect(() => {
    const bounds = outlets.map((outlet) => [
      Number(outlet.latitude),
      Number(outlet.longitude),
    ])

    if (bounds.length === 1) {
      map.setView(bounds[0], 14)
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, {
        padding: [30, 30],
        maxZoom: 13,
      })
    }
  }, [map, outlets])

  return null
}

export default function OutletMap({
  outlets = [],
  missingCoordinates = 0,
  onSelectOutlet,
}) {
  const center = useMemo(() => {
    if (!outlets.length) return [11.1271, 78.6569]

    return [
      outlets.reduce((sum, item) => sum + Number(item.latitude), 0) /
        outlets.length,
      outlets.reduce((sum, item) => sum + Number(item.longitude), 0) /
        outlets.length,
    ]
  }, [outlets])

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Outlet locations
          </h2>
          <p className="text-sm text-slate-500">
            {outlets.length} mapped outlets
            {missingCoordinates > 0 &&
              ` · ${missingCoordinates} without GPS coordinates`}
          </p>
        </div>

        <div className="flex flex-wrap gap-3 text-xs text-slate-600">
          {Object.entries(STATUS_COLORS).map(([status, color]) => (
            <span key={status} className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: color }}
              />
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </span>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200">
        <MapContainer
          center={center}
          zoom={7}
          scrollWheelZoom
          className="h-[480px] w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <MapBounds outlets={outlets} />

          {outlets.map((outlet) => (
            <CircleMarker
              key={outlet.outlet_code}
              center={[
                Number(outlet.latitude),
                Number(outlet.longitude),
              ]}
              radius={7}
              pathOptions={{
                color: getStatusColor(outlet.status),
                fillColor: getStatusColor(outlet.status),
                fillOpacity: 0.8,
                weight: 1,
              }}
            >
              <Popup>
                <div className="min-w-40 space-y-1">
                  <strong>
                    {outlet.outlet_name || 'Unnamed outlet'}
                  </strong>
                  <p className="text-xs">{outlet.outlet_code}</p>
                  <p className="text-xs">{outlet.town || 'Town unavailable'}</p>
                  <p className="text-xs">
                    Status: {outlet.status || 'Missing'}
                  </p>

                  {onSelectOutlet && (
                    <button
                      type="button"
                      onClick={() => onSelectOutlet(outlet.outlet_code)}
                      className="mt-2 text-sm font-medium text-blue-600"
                    >
                      View outlet details
                    </button>
                  )}
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>
    </section>
  )
}
