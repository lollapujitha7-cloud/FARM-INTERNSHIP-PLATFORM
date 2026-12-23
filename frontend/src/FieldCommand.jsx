
import { useState, useEffect, useRef } from 'react';
import * as ROSLIB from 'roslib';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const ros = new ROSLIB.Ros({ url: 'ws://localhost:9090' });

function App() {
  const [connected, setConnected] = useState(false);
  const [waypoints, setWaypoints] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [autoSpray, setAutoSpray] = useState(true);

  const [telemetry, setTelemetry] = useState({
    status: 'LANDED',
    lat: 15.512000,
    lon: 80.015000,
    altitude: 0.0,
    battery: 100.0,
    waypoint: 'N/A',
    roverLat: 15.512000,
    roverLon: 80.015000,
    roverStatus: 'IDLE',
    pendingAlerts: 0
  });

  const mapRef = useRef(null);
  const droneMarkerRef = useRef(null);
  const roverMarkerRef = useRef(null);
  const sprayPathRef = useRef(null);
  const surveyLayerRef = useRef(null);
  const alertMarkersRef = useRef({});

  const commandTopic = new ROSLIB.Topic({
    ros: ros,
    name: '/drone/command',
    messageType: 'std_msgs/msg/String'
  });

  const sendCommand = (cmd) => {
    commandTopic.publish({ data: cmd });
  };

  const startCustomSurvey = () => {
    sendCommand(JSON.stringify({
      action: 'MISSION',
      waypoints: waypoints.length > 0 ? waypoints : null,
      autoSpray: autoSpray
    }));
  };

  const toggleAutoSpray = () => {
    const nextVal = !autoSpray;
    setAutoSpray(nextVal);
    sendCommand(JSON.stringify({ action: 'CONFIG', autoSpray: nextVal }));
  };

  const clearSelection = () => {
    setWaypoints([]);
    setAlerts([]);
    if (surveyLayerRef.current) surveyLayerRef.current.clearLayers();
    if (sprayPathRef.current) sprayPathRef.current.setLatLngs([]);
    Object.values(alertMarkersRef.current).forEach((m) => m.remove());
    alertMarkersRef.current = {};
  };

  // 1. Initialize Esri Satellite Map & Clean Vector Markers
  useEffect(() => {
    if (mapRef.current) return;

    const map = L.map('farm-map').setView([15.5130, 80.0157], 17);

    const satelliteUrl =
      'https://arcgisonline.com' +
      'World_Imagery/MapServer/tile/{z}/{y}/{x}';

    L.tileLayer(satelliteUrl, {
      attribution: 'Tiles © Esri',
      maxZoom: 19
    }).addTo(map);

    const droneIcon = L.divIcon({
      html: `<div style="width:28px;height:28px;background:#0284c7;border:2px solid #ffffff;border-radius:50%;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.6);">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="#ffffff"><path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z"/></svg>
      </div>`,
      className: '',
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });

    const roverIcon = L.divIcon({
      html: `<div style="padding:2px 6px;background:#d97706;color:#ffffff;border:2px solid #ffffff;border-radius:4px;font-size:10px;font-weight:700;letter-spacing:0.5px;box-shadow:0 2px 6px rgba(0,0,0,0.6);">RVR</div>`,
      className: '',
      iconSize: [34, 20],
      iconAnchor: [17, 10]
    });

    droneMarkerRef.current = L.marker([15.5120, 80.0150], { icon: droneIcon }).addTo(map);
    roverMarkerRef.current = L.marker([15.5120, 80.0150], { icon: roverIcon }).addTo(map);
    sprayPathRef.current = L.polyline([], { color: '#38bdf8', weight: 3, opacity: 0.85 }).addTo(map);
    surveyLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e) => {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lon = Number(e.latlng.lng.toFixed(6));

      setWaypoints((prev) => {
        const updated = [...prev, [lat, lon]];
        surveyLayerRef.current.clearLayers();
        L.polyline(updated, { color: '#facc15', weight: 2, dashArray: '6, 6' }).addTo(surveyLayerRef.current);

        updated.forEach((pt, idx) => {
          const pinIcon = L.divIcon({
            html: `<div style="background:#0f172a;color:#facc15;border:1.5px solid #facc15;border-radius:50%;width:20px;height:20px;font-size:10px;display:flex;align-items:center;justify-content:center;font-weight:700;box-shadow:0 1px 4px rgba(0,0,0,0.6);">${idx + 1}</div>`,
            className: '',
            iconSize: [20, 20],
            iconAnchor: [10, 10]
          });
          L.marker(pt, { icon: pinIcon }).addTo(surveyLayerRef.current);
        });

        return updated;
      });
    });

    mapRef.current = map;
  }, []);

  // 2. Subscribe to Live Telemetry & OpenCV Spot-Filtered Disease Alerts
  useEffect(() => {
    ros.on('connection', () => setConnected(true));
    ros.on('close', () => setConnected(false));

    const telemetryListener = new ROSLIB.Topic({
      ros: ros,
      name: '/drone/telemetry',
      messageType: 'std_msgs/msg/String'
    });

    const alertListener = new ROSLIB.Topic({
      ros: ros,
      name: '/drone/disease_alert',
      messageType: 'std_msgs/msg/String'
    });

    telemetryListener.subscribe((msg) => {
      const data = JSON.parse(msg.data);
      setTelemetry(data);

      if (droneMarkerRef.current && sprayPathRef.current) {
        const dronePos = [data.lat, data.lon];
        droneMarkerRef.current.setLatLng(dronePos);
        if (data.altitude > 1 && data.status === 'MISSION') {
          sprayPathRef.current.addLatLng(dronePos);
        }
      }

      if (roverMarkerRef.current && data.roverLat) {
        roverMarkerRef.current.setLatLng([data.roverLat, data.roverLon]);
      }
    });

    alertListener.subscribe((msg) => {
      const alertData = JSON.parse(msg.data);

      setAlerts((prev) => {
        const exists = prev.find((a) => a.id === alertData.id);
        if (exists) {
          return prev.map((a) => (a.id === alertData.id ? alertData : a));
        }
        return [alertData, ...prev];
      });

      // Map Pin Color: Slate = Dry/Ripe Ignored | Red = Leaf Blight | Emerald = Treated
      if (mapRef.current) {
        if (alertMarkersRef.current[alertData.id]) {
          alertMarkersRef.current[alertData.id].remove();
        }
        let dotColor = '#94a3b8';
        if (alertData.requiresSpray) {
          dotColor = alertData.treated ? '#10b981' : '#ef4444';
        }

        const markerHtml = `<div style="width:16px;height:16px;background:${dotColor};border:2.5px solid #ffffff;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,0.7);"></div>`;

        const icon = L.divIcon({
          html: markerHtml,
          className: '',
          iconSize: [16, 16],
          iconAnchor: [8, 8]
        });

        const statusLabel = !alertData.requiresSpray
          ? 'IGNORED (DRY CROP)'
          : alertData.treated
          ? 'TREATED'
          : 'PENDING SPRAY';

        const marker = L.marker([alertData.lat, alertData.lon], { icon })
          .bindPopup(`Zone #${alertData.id}: ${alertData.disease} — ${statusLabel}`)
          .addTo(mapRef.current);
        alertMarkersRef.current[alertData.id] = marker;
      }
    });

    return () => {
      telemetryListener.unsubscribe();
      alertListener.unsubscribe();
    };
  }, []);

  const btnStyle = {
    padding: '9px 14px',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    backgroundColor: '#ffffff',
    color: '#0f172a'
  };

  return (
    <div style={{ padding: '20px', maxWidth: '920px', margin: '0 auto', fontFamily: 'system-ui, -apple-system, sans-serif', color: '#0f172a' }}>
      {/* Top Status Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '20px', fontWeight: '700' }}>FarmIntern FieldCommand — Autonomous UAV & Rover GCS</h2>
          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
            Click directly on satellite farmland plots to define custom survey waypoints
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: '600' }}>
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: connected ? '#10b981' : '#ef4444' }}></span>
          <span>ROS 2 BRIDGE: {connected ? 'ONLINE' : 'OFFLINE'}</span>
        </div>
      </div>

      {/* Telemetry Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '10px', marginBottom: '14px' }}>
        <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>UAV STATE</div>
          <div style={{ fontSize: '15px', fontWeight: '700', marginTop: '2px' }}>{telemetry.status}</div>
        </div>
        <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>ALTITUDE</div>
          <div style={{ fontSize: '15px', fontWeight: '700', marginTop: '2px' }}>{telemetry.altitude} m</div>
        </div>
        <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>UAV BATTERY</div>
          <div style={{ fontSize: '15px', fontWeight: '700', marginTop: '2px', color: telemetry.battery <= 20 ? '#dc2626' : '#0f172a' }}>
            {telemetry.battery}%
          </div>
        </div>
        <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>ROVER STATE</div>
          <div style={{ fontSize: '15px', fontWeight: '700', marginTop: '2px', color: '#b45309' }}>{telemetry.roverStatus}</div>
        </div>
        <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>ACTIVE ALERTS</div>
          <div style={{ fontSize: '15px', fontWeight: '700', marginTop: '2px', color: telemetry.pendingAlerts > 0 ? '#dc2626' : '#0f172a' }}>
            {telemetry.pendingAlerts} Queued
          </div>
        </div>
      </div>

      {/* Satellite Map Viewport */}
      <div id="farm-map" style={{ height: '380px', width: '100%', borderRadius: '8px', border: '1px solid #cbd5e1', marginBottom: '14px' }}></div>

      {/* Mission Control Bar */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
        <button onClick={() => sendCommand('TAKEOFF')} style={btnStyle}>
          Takeoff (15m)
        </button>
        <button onClick={startCustomSurvey} style={{ ...btnStyle, backgroundColor: '#0f172a', color: '#ffffff', borderColor: '#0f172a' }}>
          Start Field Scan ({waypoints.length > 0 ? `${waypoints.length} Waypoints` : 'Default Grid'})
        </button>
        <button onClick={toggleAutoSpray} style={{ ...btnStyle, backgroundColor: autoSpray ? '#0284c7' : '#ffffff', color: autoSpray ? '#ffffff' : '#0f172a', borderColor: '#0284c7' }}>
          Auto-Spray Mode: {autoSpray ? 'ENABLED' : 'MANUAL'}
        </button>
        {!autoSpray && telemetry.pendingAlerts > 0 && (
          <button onClick={() => sendCommand('DISPATCH_ROVER')} style={{ ...btnStyle, backgroundColor: '#d97706', color: '#ffffff', borderColor: '#d97706' }}>
            Dispatch Rover ({telemetry.pendingAlerts})
          </button>
        )}
        <button onClick={() => sendCommand('RTL')} style={btnStyle}>
          Return to Launch (RTL)
        </button>
        <button onClick={clearSelection} style={{ ...btnStyle, color: '#dc2626', borderColor: '#fecaca', marginLeft: 'auto' }}>
          Clear Waypoints
        </button>
      </div>

      {/* Crop Inspection & Treatment Log */}
      {alerts.length > 0 && (
        <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
          <div style={{ backgroundColor: '#f8fafc', padding: '10px 14px', borderBottom: '1px solid #e2e8f0', fontSize: '12px', fontWeight: '700', color: '#475569' }}>
            CROP ANOMALY & ROVER TREATMENT LOG
          </div>
          {alerts.map((a) => (
            <div key={a.id} style={{ padding: '10px 14px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
              <div>
                <strong>Zone #{a.id}</strong> — {a.disease} <span style={{ color: '#64748b' }}>({a.severity} | {a.lat}, {a.lon})</span>
              </div>
              <span style={{
                padding: '3px 8px',
                borderRadius: '4px',
                fontSize: '11px',
                fontWeight: '700',
                backgroundColor: !a.requiresSpray ? '#f1f5f9' : a.treated ? '#dcfce7' : '#fee2e2',
                color: !a.requiresSpray ? '#475569' : a.treated ? '#166534' : '#991b1b'
              }}>
                {!a.requiresSpray ? 'IGNORED (DRY CROP)' : a.treated ? 'TREATED' : 'PENDING SPRAY'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
