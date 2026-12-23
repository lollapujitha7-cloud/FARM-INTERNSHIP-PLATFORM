

import { useState, useEffect, useRef } from 'react';
import * as ROSLIB from 'roslib';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const ros = new ROSLIB.Ros({ url: 'ws://localhost:9090' });

const LABELS = {
  en: {
    title: 'FarmIntern FieldCommand — Autonomous UAV & Rover GCS',
    subtitle: 'Click directly on satellite farmland plots to define custom survey waypoints',
    bridgeOnline: 'ROS 2 BRIDGE: ONLINE',
    bridgeOffline: 'ROS 2 BRIDGE: OFFLINE',
    uavState: 'UAV STATE',
    altitude: 'ALTITUDE',
    battery: 'UAV BATTERY',
    roverState: 'ROVER STATE',
    alerts: 'ACTIVE ALERTS',
    queued: 'Queued',
    takeoff: 'Takeoff (15m)',
    scan: 'Start Field Scan',
    waypoints: 'Waypoints',
    defaultGrid: 'Default Grid',
    autoSprayOn: 'Auto-Spray: ON',
    autoSprayOff: 'Auto-Spray: MANUAL',
    dispatch: 'Dispatch Rover',
    rtl: 'Return to Launch (RTL)',
    clear: 'Clear Waypoints',
    logTitle: 'CROP ANOMALY & ROVER TREATMENT LOG',
    blight: 'Fungal Leaf Blight',
    dry: 'Dry / Harvest-Ready Foliage',
    ignored: 'IGNORED (DRY CROP)',
    treated: 'TREATED',
    pending: 'PENDING SPRAY',
    states: {
      LANDED: 'LANDED',
      TAKING_OFF: 'TAKING OFF',
      HOVERING: 'READY IN AIR',
      MISSION: 'SCANNING FIELD',
      RTL: 'RETURNING HOME',
      LANDING: 'LANDING',
      IDLE: 'IDLE',
      MOVING_TO_CROP: 'MOVING TO CROP',
      SPRAYING: 'SPRAYING',
      RETURNING: 'RETURNING'
    }
  },
  te: {
    title: 'ఫార్మ్‌ఇంటర్న్ — ఆటోమేటిక్ డ్రోన్ & రోవర్ పంట రక్షణ కేంద్రం',
    subtitle: 'తనిఖీ చేయాల్సిన మీ పొలం భాగాలపై మ్యాప్‌లో క్లిక్ చేయండి',
    bridgeOnline: 'డ్రోన్ కనెక్షన్: సిద్ధంగా ఉంది',
    bridgeOffline: 'డ్రోన్ కనెక్షన్: ఆఫ్‌లో ఉంది',
    uavState: 'డ్రోన్ స్థితి',
    altitude: 'ఎత్తు',
    battery: 'బ్యాటరీ',
    roverState: 'రోవర్ (మందు బండి)',
    alerts: 'తెగులు గుర్తింపులు',
    queued: 'మిగిలినవి',
    takeoff: '1. డ్రోన్ పైకి లేపండి (15m)',
    scan: '2. పంట తనిఖీ ప్రారంభించండి',
    waypoints: 'పాయింట్లు',
    defaultGrid: 'మొత్తం పొలం',
    autoSprayOn: 'ఆటోమేటిక్ మందు పిచికారీ: ఆన్',
    autoSprayOff: 'మందు పిచికారీ: రైతు అనుమతితో',
    dispatch: 'మందు బండిని పంపండి',
    rtl: 'డ్రోన్ వెనక్కి రప్పించండి',
    clear: 'పాయింట్లు తొలగించండి',
    logTitle: 'పంట ఆరోగ్యం & మందు పిచికారీ వివరాలు',
    blight: 'ఆకు మచ్చ తెగులు (మందు అవసరం)',
    dry: 'ఎండిన / కోతకు వచ్చిన ఆకులు (మందు వద్దు)',
    ignored: 'మందు అవసరం లేదు (ఎండిన ఆకులు)',
    treated: 'మందు పిచికారీ పూర్తయింది',
    pending: 'రోవర్ వస్తోంది...',
    states: {
      LANDED: 'భూమిపై ఉంది',
      TAKING_OFF: 'పైకి లేస్తోంది',
      HOVERING: 'తనిఖీకి సిద్ధం',
      MISSION: 'పంట తనిఖీ చేస్తోంది',
      RTL: 'వెనక్కి వస్తోంది',
      LANDING: 'కిందకు దిగుతోంది',
      IDLE: 'సిద్ధంగా ఉంది',
      MOVING_TO_CROP: 'తెగులు వద్దకు వెళ్తోంది',
      SPRAYING: 'మందు పిచికారీ చేస్తోంది',
      RETURNING: 'వెనక్కి వస్తోంది'
    }
  }
};

function FieldCommand() {
  const [lang, setLang] = useState('te'); // Default to Farmer-Friendly Telugu
  const t = LABELS[lang];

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

        const marker = L.marker([alertData.lat, alertData.lon], { icon })
          .bindPopup(`Zone #${alertData.id}: ${alertData.disease}`)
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
    padding: '10px 14px',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    backgroundColor: '#ffffff',
    color: '#0f172a'
  };

  return (
    <div style={{ padding: '20px', maxWidth: '940px', margin: '0 auto', fontFamily: 'system-ui, -apple-system, sans-serif', color: '#0f172a', backgroundColor: '#ffffff', borderRadius: '12px' }}>
      {/* Top Status & Language Switcher Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '19px', fontWeight: '700' }}>{t.title}</h2>
          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '3px' }}>{t.subtitle}</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {/* Bilingual Farmer Language Switch */}
          <div style={{ display: 'flex', border: '1px solid #cbd5e1', borderRadius: '6px', overflow: 'hidden' }}>
            <button
              type="button"
              onClick={() => setLang('te')}
              style={{ padding: '5px 10px', fontSize: '12px', fontWeight: '700', border: 'none', cursor: 'pointer', backgroundColor: lang === 'te' ? '#0f172a' : '#f8fafc', color: lang === 'te' ? '#ffffff' : '#475569' }}
            >
              తెలుగు (రైతు)
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              style={{ padding: '5px 10px', fontSize: '12px', fontWeight: '700', border: 'none', cursor: 'pointer', backgroundColor: lang === 'en' ? '#0f172a' : '#f8fafc', color: lang === 'en' ? '#ffffff' : '#475569' }}
            >
              English
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: '700' }}>
            <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: connected ? '#10b981' : '#ef4444' }}></span>
            <span>{connected ? t.bridgeOnline : t.bridgeOffline}</span>
          </div>
        </div>
      </div>

      {/* Telemetry Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '10px', marginBottom: '14px' }}>
        <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b' }}>{t.uavState}</div>
          <div style={{ fontSize: '14px', fontWeight: '700', marginTop: '3px' }}>{t.states[telemetry.status] || telemetry.status}</div>
        </div>
        <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b' }}>{t.altitude}</div>
          <div style={{ fontSize: '14px', fontWeight: '700', marginTop: '3px' }}>{telemetry.altitude} m</div>
        </div>
        <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b' }}>{t.battery}</div>
          <div style={{ fontSize: '14px', fontWeight: '700', marginTop: '3px', color: telemetry.battery <= 20 ? '#dc2626' : '#0f172a' }}>
            {telemetry.battery}%
          </div>
        </div>
        <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b' }}>{t.roverState}</div>
          <div style={{ fontSize: '14px', fontWeight: '700', marginTop: '3px', color: '#b45309' }}>{t.states[telemetry.roverStatus] || telemetry.roverStatus}</div>
        </div>
        <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b' }}>{t.alerts}</div>
          <div style={{ fontSize: '14px', fontWeight: '700', marginTop: '3px', color: telemetry.pendingAlerts > 0 ? '#dc2626' : '#0f172a' }}>
            {telemetry.pendingAlerts} {t.queued}
          </div>
        </div>
      </div>

      {/* Satellite Map Viewport */}
      <div id="farm-map" style={{ height: '380px', width: '100%', borderRadius: '8px', border: '1px solid #cbd5e1', marginBottom: '14px' }}></div>

      {/* Mission Control Bar */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
        <button onClick={() => sendCommand('TAKEOFF')} style={btnStyle}>
          {t.takeoff}
        </button>
        <button onClick={startCustomSurvey} style={{ ...btnStyle, backgroundColor: '#0f172a', color: '#ffffff', borderColor: '#0f172a' }}>
          {t.scan} ({waypoints.length > 0 ? `${waypoints.length} ${t.waypoints}` : t.defaultGrid})
        </button>
        <button onClick={toggleAutoSpray} style={{ ...btnStyle, backgroundColor: autoSpray ? '#0284c7' : '#ffffff', color: autoSpray ? '#ffffff' : '#0f172a', borderColor: '#0284c7' }}>
          {autoSpray ? t.autoSprayOn : t.autoSprayOff}
        </button>
        {!autoSpray && telemetry.pendingAlerts > 0 && (
          <button onClick={() => sendCommand('DISPATCH_ROVER')} style={{ ...btnStyle, backgroundColor: '#d97706', color: '#ffffff', borderColor: '#d97706' }}>
            {t.dispatch} ({telemetry.pendingAlerts})
          </button>
        )}
        <button onClick={() => sendCommand('RTL')} style={btnStyle}>
          {t.rtl}
        </button>
        <button onClick={clearSelection} style={{ ...btnStyle, color: '#dc2626', borderColor: '#fecaca', marginLeft: 'auto' }}>
          {t.clear}
        </button>
      </div>

      {/* Crop Inspection & Treatment Log */}
      {alerts.length > 0 && (
        <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
          <div style={{ backgroundColor: '#f8fafc', padding: '10px 14px', borderBottom: '1px solid #e2e8f0', fontSize: '12px', fontWeight: '700', color: '#475569' }}>
            {t.logTitle}
          </div>
          {alerts.map((a) => (
            <div key={a.id} style={{ padding: '10px 14px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
              <div>
                <strong>Zone #{a.id}</strong> — {a.requiresSpray ? t.blight : t.dry}{' '}
                <span style={{ color: '#64748b' }}>({a.severity})</span>
              </div>
              <span style={{
                padding: '3px 8px',
                borderRadius: '4px',
                fontSize: '11px',
                fontWeight: '700',
                backgroundColor: !a.requiresSpray ? '#f1f5f9' : a.treated ? '#dcfce7' : '#fee2e2',
                color: !a.requiresSpray ? '#475569' : a.treated ? '#166534' : '#991b1b'
              }}>
                {!a.requiresSpray ? t.ignored : a.treated ? t.treated : t.pending}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default FieldCommand;

