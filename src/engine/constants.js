export const RULES = Object.freeze({
  ALLOW: 'ALLOW',
  MITIGATE: 'MITIGATE',
  PROHIBIT: 'PROHIBIT',
});

export const SCOPES = Object.freeze({
  ADJACENT: 'ADJACENT',
  SAME_ONLY: 'SAME_ONLY',
});

export const PERMIT_STATUS = Object.freeze({
  CLEAR: 'CLEAR',
  MITIGATION_REQUIRED: 'MITIGATION_REQUIRED',
  PROHIBITED: 'PROHIBITED',
  OVERRIDDEN: 'OVERRIDDEN',
});

export const DEFAULT_ZONES = [
  {
    id: 'BAY-1',
    name: 'Bay 1 — Solvent & Cryo Manifold',
    shortName: 'Bay 1',
    category: 'Process Fluid',
    x: 40,
    y: 40,
    width: 210,
    height: 120,
  },
  {
    id: 'BAY-2',
    name: 'Bay 2 — Fabrication & Welding',
    shortName: 'Bay 2',
    category: 'Mechanical',
    x: 295,
    y: 40,
    width: 210,
    height: 120,
  },
  {
    id: 'BAY-3',
    name: 'Bay 3 — Main Switchgear',
    shortName: 'Bay 3',
    category: 'High Voltage',
    x: 550,
    y: 40,
    width: 210,
    height: 120,
  },
  {
    id: 'BAY-4',
    name: 'Bay 4 — ISO-5 Cleanroom',
    shortName: 'Bay 4',
    category: 'Controlled Env',
    x: 40,
    y: 215,
    width: 210,
    height: 120,
  },
  {
    id: 'BAY-5',
    name: 'Bay 5 — Overhead Crane Corridor',
    shortName: 'Bay 5',
    category: 'Heavy Rigging',
    x: 295,
    y: 215,
    width: 210,
    height: 120,
  },
  {
    id: 'BAY-6',
    name: 'Bay 6 — Propulsion Test Rig',
    shortName: 'Bay 6',
    category: 'Testing',
    x: 550,
    y: 215,
    width: 210,
    height: 120,
  },
];

// Undirected physical adjacency graph (shared blast wall, ventilation duct, or corridor)
export const DEFAULT_ADJACENCIES = [
  { from: 'BAY-1', to: 'BAY-2', barrier: 'Shared fire partition & exhaust manifold' },
  { from: 'BAY-1', to: 'BAY-4', barrier: 'Positive-pressure airlock corridor' },
  { from: 'BAY-2', to: 'BAY-3', barrier: 'Cable tray bulkhead' },
  { from: 'BAY-2', to: 'BAY-5', barrier: 'Open gantry access bay' },
  { from: 'BAY-3', to: 'BAY-6', barrier: 'High-current busbar conduit' },
  { from: 'BAY-4', to: 'BAY-5', barrier: 'Equipment transfer airlock' },
  { from: 'BAY-5', to: 'BAY-6', barrier: 'Shared overhead rail corridor' },
];

export const DEFAULT_HAZARDS = [
  { id: 'HOT_WORK', label: 'Hot Work / Welding', code: 'HW' },
  { id: 'FLAMMABLE_VENT', label: 'Flammable / Solvent Venting', code: 'FV' },
  { id: 'CONFINED_SPACE', label: 'Confined Space Entry', code: 'CS' },
  { id: 'HIGH_VOLTAGE', label: 'High-Voltage LOTO', code: 'HV' },
  { id: 'OVERHEAD_LIFT', label: 'Heavy Crane / Overhead Lift', code: 'OL' },
  { id: 'RADIATION_NDT', label: 'Radiography / X-Ray NDT', code: 'RN' },
];

export function matrixPairKey(hazardA, hazardB) {
  return [hazardA, hazardB].sort().join('::');
}

function buildDefaultMatrix() {
  const entries = [
    // Hot Work pairs
    ['HOT_WORK', 'HOT_WORK', RULES.MITIGATE, SCOPES.SAME_ONLY, 'Concurrent ignition sources in one bay require dedicated fire watch.'],
    ['HOT_WORK', 'FLAMMABLE_VENT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Ignition hazard across vapor dispersion boundary (API RP 2009).'],
    ['HOT_WORK', 'CONFINED_SPACE', RULES.PROHIBIT, SCOPES.SAME_ONLY, 'Smoke/fume accumulation endangers confined-space entrants; adjacent bays require gas monitoring.'],
    ['HOT_WORK', 'HIGH_VOLTAGE', RULES.MITIGATE, SCOPES.ADJACENT, 'Spark shielding and arc-flash boundary verification required near energized switchgear.'],
    ['HOT_WORK', 'OVERHEAD_LIFT', RULES.PROHIBIT, SCOPES.SAME_ONLY, 'Suspended loads forbidden above active welding stations.'],
    ['HOT_WORK', 'RADIATION_NDT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Radiography exclusion zone prohibits adjacent hot-work personnel occupancy.'],

    // Flammable Venting pairs
    ['FLAMMABLE_VENT', 'FLAMMABLE_VENT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Simultaneous venting risks exceeding LEL capacity of shared exhaust manifold.'],
    ['FLAMMABLE_VENT', 'CONFINED_SPACE', RULES.PROHIBIT, SCOPES.ADJACENT, 'Vapor ingress into confined space poses immediate asphyxiation/explosion risk.'],
    ['FLAMMABLE_VENT', 'HIGH_VOLTAGE', RULES.PROHIBIT, SCOPES.ADJACENT, 'Switchgear arc energy cannot overlap flammable vapor release in adjacent zone.'],
    ['FLAMMABLE_VENT', 'OVERHEAD_LIFT', RULES.MITIGATE, SCOPES.ADJACENT, 'Rigging spark arrestors and continuous LEL gas monitoring required.'],
    ['FLAMMABLE_VENT', 'RADIATION_NDT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Active venting requires immediate operator access incompatible with NDT radiation cordon.'],

    // Confined Space pairs
    ['CONFINED_SPACE', 'CONFINED_SPACE', RULES.MITIGATE, SCOPES.SAME_ONLY, 'Single rescue team cannot cover multiple simultaneous entries in the same bay.'],
    ['CONFINED_SPACE', 'HIGH_VOLTAGE', RULES.PROHIBIT, SCOPES.SAME_ONLY, 'Energized high-voltage work forbidden inside same zone as confined-space entry.'],
    ['CONFINED_SPACE', 'OVERHEAD_LIFT', RULES.PROHIBIT, SCOPES.SAME_ONLY, 'Overhead loads cannot traverse above confined-space egress hatch.'],
    ['CONFINED_SPACE', 'RADIATION_NDT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Entrants cannot evacuate rapidly during radiography exposure.'],

    // High Voltage pairs
    ['HIGH_VOLTAGE', 'HIGH_VOLTAGE', RULES.MITIGATE, SCOPES.SAME_ONLY, 'Dual LOTO isolation locks and unified switching supervisor required.'],
    ['HIGH_VOLTAGE', 'OVERHEAD_LIFT', RULES.PROHIBIT, SCOPES.SAME_ONLY, 'Crane boom swing clearance conflicts with high-voltage isolation perimeter.'],
    ['HIGH_VOLTAGE', 'RADIATION_NDT', RULES.MITIGATE, SCOPES.ADJACENT, 'Verify radiation barrier attenuation before switching operations.'],

    // Overhead Lift pairs
    ['OVERHEAD_LIFT', 'OVERHEAD_LIFT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Shared gantry rail and swing radius prohibit dual heavy lifts across adjacent bays.'],
    ['OVERHEAD_LIFT', 'RADIATION_NDT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Crane operators cannot enter radiography exclusion zone across adjacent bays.'],

    // Radiography pairs
    ['RADIATION_NDT', 'RADIATION_NDT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Overlapping ionizing radiation sources exceed boundary dose limits.'],
  ];

  const matrix = {};
  for (const [a, b, rule, scope, rationale] of entries) {
    matrix[matrixPairKey(a, b)] = { rule, scope, rationale };
  }
  return matrix;
}

export function createDefaultSiteConfig(projectKey = 'OPS') {
  return {
    projectKey,
    siteName: 'Apex Cleanroom & Propulsion Facility — Sector North',
    zones: DEFAULT_ZONES.map((z) => ({ ...z })),
    adjacencies: DEFAULT_ADJACENCIES.map((e) => ({ ...e })),
    hazards: DEFAULT_HAZARDS.map((h) => ({ ...h })),
    matrix: buildDefaultMatrix(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Generates realistic industrial Permit-to-Work demo scenarios anchored to tomorrow
 * so live judging always sees valid upcoming windows with zero timestamp backdating.
 */
export function buildDemoPermitTemplates(baseDate = new Date()) {
  const tomorrow = new Date(baseDate.getTime() + 24 * 60 * 60 * 1000);
  const yyyy = tomorrow.getUTCFullYear();
  const mm = String(tomorrow.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(tomorrow.getUTCDate()).padStart(2, '0');
  const iso = (hour, min = 0) =>
    `${yyyy}-${mm}-${dd}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00.000Z`;

  return [
    {
      seedId: 'PTW-1',
      summary: '[PTW] Cryo Manifold Solvent Purge & Line Venting — Bay 1',
      description: 'Controlled nitrogen purge and isopropyl solvent line venting on Cryo Manifold B1-04.',
      zoneId: 'BAY-1',
      hazardClass: 'FLAMMABLE_VENT',
      startTime: iso(13, 0),
      endTime: iso(16, 0),
      contractor: 'CryoOps Field Team A',
    },
    {
      seedId: 'PTW-2',
      summary: '[PTW] TIG Structural Frame Welding on Support Cradle — Bay 2',
      description: 'High-amperage TIG welding on actuator mount frame in Fabrication Bay 2.',
      zoneId: 'BAY-2',
      hazardClass: 'HOT_WORK',
      startTime: iso(14, 0),
      endTime: iso(16, 30),
      contractor: 'FabWorks Mechanical',
    },
    {
      seedId: 'PTW-3',
      summary: '[PTW] 13.8kV Main Busbar Breaker Calibration (LOTO) — Bay 3',
      description: 'Primary substation switchgear lockout/tagout and relay calibration.',
      zoneId: 'BAY-3',
      hazardClass: 'HIGH_VOLTAGE',
      startTime: iso(15, 0),
      endTime: iso(17, 30),
      contractor: 'GridSafe Electrical',
    },
    {
      seedId: 'PTW-4',
      summary: '[PTW] 12-Ton Cryo Vessel Gantry Lift — Bay 5',
      description: 'Overhead bridge crane rigging to relocate pressure vessel from staging to Bay 6 transfer rail.',
      zoneId: 'BAY-5',
      hazardClass: 'OVERHEAD_LIFT',
      startTime: iso(10, 0),
      endTime: iso(12, 30),
      contractor: 'Apex Heavy Rigging',
    },
    {
      seedId: 'PTW-5',
      summary: '[PTW] Weld Seam Gamma Radiography (NDT) — Bay 6',
      description: 'Ir-192 radiographic weld inspection on propulsion nozzle housing inside Bay 6 test cell.',
      zoneId: 'BAY-6',
      hazardClass: 'RADIATION_NDT',
      startTime: iso(11, 0),
      endTime: iso(13, 0),
      contractor: 'NDT Integrity Labs',
    },
    {
      seedId: 'PTW-6',
      summary: '[PTW] HEPA Plenum Confined Space Filter Swap — Bay 4',
      description: 'Scheduled confined-space airlock entry to replace ISO-5 cleanroom ceiling HEPA filters.',
      zoneId: 'BAY-4',
      hazardClass: 'CONFINED_SPACE',
      startTime: iso(16, 30),
      endTime: iso(18, 30),
      contractor: 'CleanAir Specialists',
    },
  ];
}
