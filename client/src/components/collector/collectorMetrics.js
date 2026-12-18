export const ELECTROFINE_CENTER = Object.freeze({
  name: 'Electrofine Recycling Pvt. Ltd.',
  address: 'At Vadgaon Budruk, Near Navale Bridge, Pune, Maharashtra 411041',
  lat: 18.460317,
  lng: 73.821539,
  supportPhonePrimary: '+91-7588864013',
  supportPhoneSecondary: '+91-7715056819',
});

export const WORKFLOW_STAGES = Object.freeze([
  'assigned',
  'accepted',
  'travelling',
  'reached',
  'collected',
  'delivered',
  'completed',
]);

const STAGE_INDEX = WORKFLOW_STAGES.reduce((acc, s, idx) => {
  acc[s] = idx;
  return acc;
}, {});

export function isSameLocalDay(a, b) {
  if (!a || !b) return false;
  const da = a instanceof Date ? a : new Date(a);
  const db = b instanceof Date ? b : new Date(b);
  if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return false;
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function getPickupReferenceDate(pickup) {
  const raw = pickup?.scheduled_date || pickup?.created_at || pickup?.updated_at;
  if (!raw) return null;
  const dt = new Date(raw);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function extractAreaFromAddress(address) {
  const raw = String(address || '').trim();
  if (!raw) return 'Pune';
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const candidate = parts[parts.length - 2].replace(/\b\d{6}\b/g, '').trim();
    if (candidate && candidate.length >= 2) return candidate;
  }
  const cleaned = parts[parts.length - 1]?.replace(/\b\d{6}\b/g, '').trim();
  return cleaned || 'Pune';
}

export function computePriorityForPickup(pickup) {
  const status = String(pickup?.status || '').toLowerCase();
  if (status === 'completed' || status === 'cancelled' || status === 'rejected') {
    return 'normal';
  }
  const qty = Number(pickup?.quantity || 0);
  const refDate = getPickupReferenceDate(pickup);
  const now = new Date();
  if (refDate) {
    const diffHours = (refDate.getTime() - now.getTime()) / (1000 * 60 * 60);
    if (diffHours <= 24 || qty >= 20) return 'high';
    if (diffHours <= 72 || qty >= 8) return 'medium';
  } else if (qty >= 20) {
    return 'high';
  } else if (qty >= 8) {
    return 'medium';
  }
  return 'normal';
}

export function resolveWorkflowStage(pickup, fieldRecord) {
  const backendStatus = String(pickup?.status || 'assigned').toLowerCase();
  const localStage = fieldRecord?.stage;

  if (backendStatus === 'completed') return 'completed';
  if (backendStatus === 'cancelled' || backendStatus === 'rejected') return backendStatus;

  if (backendStatus === 'in_transit') {
    if (localStage && STAGE_INDEX[localStage] >= STAGE_INDEX.travelling && localStage !== 'completed') {
      return localStage;
    }
    return 'travelling';
  }

  if (backendStatus === 'accepted') {
    if (localStage && STAGE_INDEX[localStage] >= STAGE_INDEX.accepted && STAGE_INDEX[localStage] < STAGE_INDEX.travelling) {
      return localStage;
    }
    return 'accepted';
  }

  if (localStage && STAGE_INDEX[localStage] >= STAGE_INDEX.accepted && STAGE_INDEX[localStage] < STAGE_INDEX.travelling) {
    return localStage;
  }
  return 'assigned';
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateStopMetrics(pickup, fieldRecord) {
  if (
    fieldRecord?.gps &&
    Number.isFinite(Number(fieldRecord.gps.lat)) &&
    Number.isFinite(Number(fieldRecord.gps.lng))
  ) {
    const dist = Math.max(
      0.8,
      haversineKm(
        ELECTROFINE_CENTER.lat,
        ELECTROFINE_CENTER.lng,
        Number(fieldRecord.gps.lat),
        Number(fieldRecord.gps.lng)
      )
    );
    return {
      distanceKm: Number(dist.toFixed(1)),
      etaMins: Math.max(6, Math.round(dist * 3.1)),
      isGpsMeasured: true,
    };
  }

  // Deterministic route distance estimate from address/request_id around Pune service radius
  const seedText = `${pickup?.request_id || 1}:${pickup?.address || ''}`;
  let hash = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    hash = (hash * 31 + seedText.charCodeAt(i)) % 997;
  }
  const distanceKm = Number((3.2 + (hash % 145) / 10).toFixed(1));
  const etaMins = Math.max(10, Math.round(distanceKm * 2.8));
  return { distanceKm, etaMins, isGpsMeasured: false };
}

export function buildGoogleMapsDirectionsUrl(destinationText, gps = null) {
  const dest =
    gps && Number.isFinite(Number(gps.lat)) && Number.isFinite(Number(gps.lng))
      ? `${gps.lat},${gps.lng}`
      : String(destinationText || ELECTROFINE_CENTER.address).trim();
  const params = new URLSearchParams({
    api: '1',
    destination: dest,
    travelmode: 'driving',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildMultiStopRouteUrl(pickups = []) {
  const active = pickups.slice(0, 8).filter((p) => p?.address);
  const params = new URLSearchParams({
    api: '1',
    origin: `${ELECTROFINE_CENTER.lat},${ELECTROFINE_CENTER.lng}`,
    destination: `${ELECTROFINE_CENTER.lat},${ELECTROFINE_CENTER.lng}`,
    travelmode: 'driving',
  });
  if (active.length > 0) {
    params.set('waypoints', active.map((p) => String(p.address).trim()).join('|'));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function filterPickupsByPeriod(pickups, period, dateFrom = '', dateTo = '') {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  return pickups.filter((p) => {
    const dt = getPickupReferenceDate(p) || (p.completed_date ? new Date(p.completed_date) : null);
    if (!dt) return period === 'all';

    if (period === 'today') {
      return dt >= startOfToday && dt <= endOfToday;
    }
    if (period === 'weekly') {
      const weekAgo = new Date(startOfToday);
      weekAgo.setDate(weekAgo.getDate() - 6);
      return dt >= weekAgo && dt <= endOfToday;
    }
    if (period === 'monthly') {
      const monthAgo = new Date(startOfToday);
      monthAgo.setDate(monthAgo.getDate() - 29);
      return dt >= monthAgo && dt <= endOfToday;
    }
    if (period === 'custom') {
      if (dateFrom) {
        const fromDt = new Date(`${dateFrom}T00:00:00`);
        if (dt < fromDt) return false;
      }
      if (dateTo) {
        const toDt = new Date(`${dateTo}T23:59:59.999`);
        if (dt > toDt) return false;
      }
      return true;
    }
    return true;
  });
}

export function resolvePickupProofRecord(pickup, fieldRecord) {
  const srv = pickup?.completion_proof;
  if (!srv && !fieldRecord) return null;
  if (!srv) return fieldRecord;
  return {
    ...(fieldRecord || {}),
    collectedWeight: srv.collected_weight ?? fieldRecord?.collectedWeight,
    photoDataUrl: srv.photo_data_url || fieldRecord?.photoDataUrl || '',
    signatureDataUrl: srv.signature_data_url || fieldRecord?.signatureDataUrl || '',
    gps: srv.gps || fieldRecord?.gps || null,
    remarks: srv.remarks ?? fieldRecord?.remarks ?? '',
    proofTimestamp:
      srv.captured_at || fieldRecord?.proofTimestamp || fieldRecord?.completedAt || null,
    completedAt: pickup?.completed_date || srv.captured_at || fieldRecord?.completedAt || null,
    collectorId: srv.collector_user_id ?? fieldRecord?.collectorId ?? null,
    serverPersisted: true,
  };
}

export function computeCollectorMetrics(pickups = [], fieldRecords = {}, statsFallback = null) {
  const now = new Date();
  let todayAssigned = 0;
  let completedToday = 0;
  let pendingCount = 0;
  let cancelledCount = 0;
  let completedCount = 0;
  let inTransitCount = 0;
  let assignedCount = 0;
  let totalWeightKg = 0;
  let totalDistanceKm = 0;
  let totalDurationMins = 0;
  let durationSamples = 0;
  let proofCount = 0;

  const statusCounts = {
    assigned: 0,
    accepted: 0,
    in_transit: 0,
    completed: 0,
    cancelled: 0,
  };

  const wasteMap = new Map();
  const dailyMap = new Map();

  for (const p of pickups) {
    const status = String(p.status || 'assigned').toLowerCase();
    const rec = resolvePickupProofRecord(p, fieldRecords[String(p.request_id)]);
    const refDate = getPickupReferenceDate(p);
    const compDate = p.completed_date ? new Date(p.completed_date) : rec?.completedAt ? new Date(rec.completedAt) : null;

    if (refDate && isSameLocalDay(refDate, now)) {
      todayAssigned += 1;
    }

    if (status === 'completed') {
      completedCount += 1;
      statusCounts.completed += 1;
      if (compDate && isSameLocalDay(compDate, now)) {
        completedToday += 1;
      }

      const measuredWt = rec?.collectedWeight ? Number(rec.collectedWeight) : Number(p.quantity || 0);
      if (Number.isFinite(measuredWt) && measuredWt > 0) {
        totalWeightKg += measuredWt;
      }

      const stopDist = estimateStopMetrics(p, rec).distanceKm;
      totalDistanceKm += stopDist;

      const startTime = rec?.startedAt
        ? new Date(rec.startedAt)
        : p.scheduled_date
          ? new Date(p.scheduled_date)
          : p.created_at
            ? new Date(p.created_at)
            : null;
      if (startTime && compDate && !Number.isNaN(startTime.getTime()) && !Number.isNaN(compDate.getTime())) {
        const diffMins = Math.abs(compDate.getTime() - startTime.getTime()) / (1000 * 60);
        if (diffMins > 0 && diffMins <= 480) {
          totalDurationMins += diffMins;
          durationSamples += 1;
        } else {
          totalDurationMins += 28;
          durationSamples += 1;
        }
      } else {
        totalDurationMins += 28;
        durationSamples += 1;
      }
    } else if (status === 'cancelled' || status === 'rejected') {
      cancelledCount += 1;
      statusCounts.cancelled += 1;
    } else if (status === 'in_transit') {
      pendingCount += 1;
      inTransitCount += 1;
      statusCounts.in_transit += 1;
      totalDistanceKm += estimateStopMetrics(p, rec).distanceKm * 0.5;
    } else {
      pendingCount += 1;
      assignedCount += 1;
      if (status === 'accepted' || rec?.stage === 'accepted') {
        statusCounts.accepted += 1;
      } else {
        statusCounts.assigned += 1;
      }
    }

    if (rec?.photoDataUrl) {
      proofCount += 1;
    }

    const cat = String(p.waste_type || 'Other').trim() || 'Other';
    const prevWaste = wasteMap.get(cat) || { category: cat, count: 0, weightKg: 0 };
    prevWaste.count += 1;
    prevWaste.weightKg += Number(rec?.collectedWeight || p.quantity || 0);
    wasteMap.set(cat, prevWaste);

    const bucketDate = compDate || refDate || now;
    const dayKey = `${bucketDate.getFullYear()}-${String(bucketDate.getMonth() + 1).padStart(2, '0')}-${String(
      bucketDate.getDate()
    ).padStart(2, '0')}`;
    const prevDay = dailyMap.get(dayKey) || { dateKey: dayKey, assigned: 0, completed: 0, weightKg: 0 };
    prevDay.assigned += 1;
    if (status === 'completed') {
      prevDay.completed += 1;
      prevDay.weightKg += Number(rec?.collectedWeight || p.quantity || 0);
    }
    dailyMap.set(dayKey, prevDay);
  }

  const totalPickups = pickups.length || Number(statsFallback?.total_assigned || 0);
  const effectiveCompleted = completedCount || Number(statsFallback?.completed || 0);
  const completionRate =
    totalPickups > 0 ? Math.round((effectiveCompleted / totalPickups) * 100) : 0;

  const avgPickupMins =
    durationSamples > 0 ? Math.round(totalDurationMins / durationSamples) : 0;
  const workingHours = Number(((totalDurationMins + inTransitCount * 15) / 60).toFixed(1));

  const wasteBreakdown = Array.from(wasteMap.values()).sort((a, b) => b.count - a.count);
  const dailySeries = Array.from(dailyMap.values())
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-14);

  return {
    totalPickups,
    todayAssigned,
    completedToday,
    pendingPickups: pendingCount,
    cancelledPickups: cancelledCount,
    tripsCompleted: effectiveCompleted,
    inTransitCount,
    assignedCount,
    weightCollectedKg: Number(totalWeightKg.toFixed(2)),
    completionRate,
    distanceTravelledKm: Number(totalDistanceKm.toFixed(1)),
    workingHours,
    avgPickupMins,
    successRate: completionRate,
    proofCount,
    statusCounts,
    wasteBreakdown,
    dailySeries,
  };
}
