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
  INVALID: 'INVALID',
});

// Shared 6-bay spatial coordinates for the 800x390 architectural mimic SVG
const BAY_SLOTS = [
  { id: 'BAY-1', x: 40, y: 40, width: 210, height: 120 },
  { id: 'BAY-2', x: 295, y: 40, width: 210, height: 120 },
  { id: 'BAY-3', x: 550, y: 40, width: 210, height: 120 },
  { id: 'BAY-4', x: 40, y: 215, width: 210, height: 120 },
  { id: 'BAY-5', x: 295, y: 215, width: 210, height: 120 },
  { id: 'BAY-6', x: 550, y: 215, width: 210, height: 120 },
];

function withGeometry(defs) {
  return defs.map((d, idx) => ({
    ...BAY_SLOTS[idx],
    ...d,
  }));
}

export const DEFAULT_ZONES = withGeometry([
  {
    id: 'BAY-1',
    name: 'Bay 1: Solvent & Cryo Manifold',
    shortName: 'Bay 1',
    category: 'Process Fluid',
  },
  {
    id: 'BAY-2',
    name: 'Bay 2: Fabrication & Welding',
    shortName: 'Bay 2',
    category: 'Mechanical',
  },
  {
    id: 'BAY-3',
    name: 'Bay 3: Main Switchgear',
    shortName: 'Bay 3',
    category: 'High Voltage',
  },
  {
    id: 'BAY-4',
    name: 'Bay 4: ISO-5 Cleanroom',
    shortName: 'Bay 4',
    category: 'Controlled Env',
  },
  {
    id: 'BAY-5',
    name: 'Bay 5: Overhead Crane Corridor',
    shortName: 'Bay 5',
    category: 'Heavy Rigging',
  },
  {
    id: 'BAY-6',
    name: 'Bay 6: Propulsion Test Rig',
    shortName: 'Bay 6',
    category: 'Testing',
  },
]);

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
    ['HOT_WORK', 'HOT_WORK', RULES.MITIGATE, SCOPES.SAME_ONLY, 'Concurrent ignition sources in one bay require dedicated fire watch.'],
    ['HOT_WORK', 'FLAMMABLE_VENT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Ignition hazard across vapor dispersion boundary (API RP 2009).'],
    ['HOT_WORK', 'CONFINED_SPACE', RULES.PROHIBIT, SCOPES.SAME_ONLY, 'Smoke/fume accumulation endangers confined-space entrants; adjacent bays require gas monitoring.'],
    ['HOT_WORK', 'HIGH_VOLTAGE', RULES.MITIGATE, SCOPES.ADJACENT, 'Spark shielding and arc-flash boundary verification required near energized switchgear.'],
    ['HOT_WORK', 'OVERHEAD_LIFT', RULES.PROHIBIT, SCOPES.SAME_ONLY, 'Suspended loads forbidden above active welding stations.'],
    ['HOT_WORK', 'RADIATION_NDT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Radiography exclusion zone prohibits adjacent hot-work personnel occupancy.'],

    ['FLAMMABLE_VENT', 'FLAMMABLE_VENT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Simultaneous venting risks exceeding LEL capacity of shared exhaust manifold.'],
    ['FLAMMABLE_VENT', 'CONFINED_SPACE', RULES.PROHIBIT, SCOPES.ADJACENT, 'Vapor ingress into confined space poses immediate asphyxiation/explosion risk.'],
    ['FLAMMABLE_VENT', 'HIGH_VOLTAGE', RULES.PROHIBIT, SCOPES.ADJACENT, 'Switchgear arc energy cannot overlap flammable vapor release in adjacent zone.'],
    ['FLAMMABLE_VENT', 'OVERHEAD_LIFT', RULES.MITIGATE, SCOPES.ADJACENT, 'Rigging spark arrestors and continuous LEL gas monitoring required.'],
    ['FLAMMABLE_VENT', 'RADIATION_NDT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Active venting requires immediate operator access incompatible with NDT radiation cordon.'],

    ['CONFINED_SPACE', 'CONFINED_SPACE', RULES.MITIGATE, SCOPES.SAME_ONLY, 'Single rescue team cannot cover multiple simultaneous entries in the same bay.'],
    ['CONFINED_SPACE', 'HIGH_VOLTAGE', RULES.PROHIBIT, SCOPES.SAME_ONLY, 'Energized high-voltage work forbidden inside same zone as confined-space entry.'],
    ['CONFINED_SPACE', 'OVERHEAD_LIFT', RULES.PROHIBIT, SCOPES.SAME_ONLY, 'Overhead loads cannot traverse above confined-space egress hatch.'],
    ['CONFINED_SPACE', 'RADIATION_NDT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Entrants cannot evacuate rapidly during radiography exposure.'],

    ['HIGH_VOLTAGE', 'HIGH_VOLTAGE', RULES.MITIGATE, SCOPES.SAME_ONLY, 'Dual LOTO isolation locks and unified switching supervisor required.'],
    ['HIGH_VOLTAGE', 'OVERHEAD_LIFT', RULES.PROHIBIT, SCOPES.SAME_ONLY, 'Crane boom swing clearance conflicts with high-voltage isolation perimeter.'],
    ['HIGH_VOLTAGE', 'RADIATION_NDT', RULES.MITIGATE, SCOPES.ADJACENT, 'Verify radiation barrier attenuation before switching operations.'],

    ['OVERHEAD_LIFT', 'OVERHEAD_LIFT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Shared gantry rail and swing radius prohibit dual heavy lifts across adjacent bays.'],
    ['OVERHEAD_LIFT', 'RADIATION_NDT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Crane operators cannot enter radiography exclusion zone across adjacent bays.'],

    ['RADIATION_NDT', 'RADIATION_NDT', RULES.PROHIBIT, SCOPES.ADJACENT, 'Overlapping ionizing radiation sources exceed boundary dose limits.'],
  ];

  const matrix = {};
  for (const [a, b, rule, scope, rationale] of entries) {
    matrix[matrixPairKey(a, b)] = { rule, scope, rationale };
  }
  return matrix;
}

/**
 * Four Specialized Industry facility presets sharing canonical bay & hazard IDs
 * so live Jira tickets, Rovo actions, and MCP clients remain compatible when switching sites.
 */
export const INDUSTRY_PRESETS = Object.freeze({
  CLEANROOM_PROPULSION: {
    id: 'CLEANROOM_PROPULSION',
    industry: 'Aerospace & Cleanroom',
    siteName: 'Apex Cleanroom & Propulsion Facility, Sector North',
    envelopeLabel: 'SECTOR NORTH / 6-BAY PHYSICAL CONTAINMENT ENVELOPE',
    zones: DEFAULT_ZONES,
    adjacencies: DEFAULT_ADJACENCIES,
    hazards: DEFAULT_HAZARDS,
  },
  HYPERSCALE_DATACENTER: {
    id: 'HYPERSCALE_DATACENTER',
    industry: 'Hyperscale Data Center',
    siteName: 'Tier-IV Cloud Data Center, Hall West',
    envelopeLabel: 'HALL WEST / 6-ZONE TIER-IV CRITICAL INFRASTRUCTURE ENVELOPE',
    zones: withGeometry([
      { id: 'BAY-1', name: 'Bay 1: Li-Ion Battery Gallery', shortName: 'Bay 1', category: 'Energy Storage' },
      { id: 'BAY-2', name: 'Bay 2: Chiller & Glycol Plant', shortName: 'Bay 2', category: 'Thermal Cooling' },
      { id: 'BAY-3', name: 'Bay 3: 13.8kV Medium-Voltage Switchgear', shortName: 'Bay 3', category: 'Primary Power' },
      { id: 'BAY-4', name: 'Bay 4: Server Hall A (Hot Aisle)', shortName: 'Bay 4', category: 'Compute Floor' },
      { id: 'BAY-5', name: 'Bay 5: Generator & Fuel Day-Tank Yard', shortName: 'Bay 5', category: 'Backup Power' },
      { id: 'BAY-6', name: 'Bay 6: Core Fiber & Roof Rigging Deck', shortName: 'Bay 6', category: 'Network Spine' },
    ]),
    adjacencies: [
      { from: 'BAY-1', to: 'BAY-2', barrier: 'Shared hydrogen exhaust & coolant bulkhead' },
      { from: 'BAY-1', to: 'BAY-4', barrier: 'Fire-rated battery isolation wall' },
      { from: 'BAY-2', to: 'BAY-3', barrier: 'Chilled-water pipe chase & feeder wall' },
      { from: 'BAY-2', to: 'BAY-5', barrier: 'Service corridor & fuel manifold wall' },
      { from: 'BAY-3', to: 'BAY-6', barrier: 'High-voltage riser & telemetry shaft' },
      { from: 'BAY-4', to: 'BAY-5', barrier: 'Acoustic blast partition' },
      { from: 'BAY-5', to: 'BAY-6', barrier: 'Shared crane lift corridor above generator deck' },
    ],
    hazards: [
      { id: 'HOT_WORK', label: 'Hot Work / Brazing', code: 'HW' },
      { id: 'FLAMMABLE_VENT', label: 'Battery Off-Gas / Fuel Purge', code: 'FV' },
      { id: 'CONFINED_SPACE', label: 'Underfloor Plenum Entry', code: 'CS' },
      { id: 'HIGH_VOLTAGE', label: 'MV Switchgear LOTO', code: 'HV' },
      { id: 'OVERHEAD_LIFT', label: 'Chiller / Gen Crane Lift', code: 'OL' },
      { id: 'RADIATION_NDT', label: 'High-Energy Arc / X-Ray Scan', code: 'RN' },
    ],
  },
  ENERGY_REFINERY: {
    id: 'ENERGY_REFINERY',
    industry: 'Energy & Process Refinery',
    siteName: 'Coastal Process Refinery, Hydrocracker Unit 4',
    envelopeLabel: 'UNIT 4 / 6-ZONE HYDROCARBON SIMOPS ENVELOPE',
    zones: withGeometry([
      { id: 'BAY-1', name: 'Bay 1: Vapor Recovery & Flare Header', shortName: 'Bay 1', category: 'Hydrocarbon' },
      { id: 'BAY-2', name: 'Bay 2: Piping Weld & Fabrication Deck', shortName: 'Bay 2', category: 'Hot Maintenance' },
      { id: 'BAY-3', name: 'Bay 3: Unit 4 Motor Control Center', shortName: 'Bay 3', category: 'Electrical' },
      { id: 'BAY-4', name: 'Bay 4: Reactor Vessel Manway', shortName: 'Bay 4', category: 'Vessel Entry' },
      { id: 'BAY-5', name: 'Bay 5: Pipe Rack Crane Lane', shortName: 'Bay 5', category: 'Heavy Lift' },
      { id: 'BAY-6', name: 'Bay 6: Weld Seam Radiography Cell', shortName: 'Bay 6', category: 'NDT Inspection' },
    ]),
    adjacencies: [
      { from: 'BAY-1', to: 'BAY-2', barrier: 'Shared hydrocarbon vapor dispersion zone (30m)' },
      { from: 'BAY-1', to: 'BAY-4', barrier: 'Process manifold tie-in gallery' },
      { from: 'BAY-2', to: 'BAY-3', barrier: 'Blast-resistant electrical room wall' },
      { from: 'BAY-2', to: 'BAY-5', barrier: 'Shared main turnaround access road' },
      { from: 'BAY-3', to: 'BAY-6', barrier: 'Cable trench & instrumentation boundary' },
      { from: 'BAY-4', to: 'BAY-5', barrier: 'Reactor deck rigging envelope' },
      { from: 'BAY-5', to: 'BAY-6', barrier: 'Shared radiation barrier cordon & crane swing' },
    ],
    hazards: DEFAULT_HAZARDS,
  },
  BIOTECH_BSL3: {
    id: 'BIOTECH_BSL3',
    industry: 'Biotech & Clinical Lab',
    siteName: 'BioVanguard BSL-3 Clinical Facility, Wing C',
    envelopeLabel: 'WING C / 6-SUITE BIOSAFETY CONTAINMENT ENVELOPE',
    zones: withGeometry([
      { id: 'BAY-1', name: 'Bay 1: Solvent & VHP Fumigation Lock', shortName: 'Bay 1', category: 'Decontamination' },
      { id: 'BAY-2', name: 'Bay 2: Autoclave Steam Line Service', shortName: 'Bay 2', category: 'Thermal Service' },
      { id: 'BAY-3', name: 'Bay 3: Emergency Power & ATS Panel', shortName: 'Bay 3', category: 'Critical Power' },
      { id: 'BAY-4', name: 'Bay 4: BSL-3 Negative-Pressure Suite', shortName: 'Bay 4', category: 'Containment' },
      { id: 'BAY-5', name: 'Bay 5: Bioreactor Rigging Corridor', shortName: 'Bay 5', category: 'Equipment Move' },
      { id: 'BAY-6', name: 'Bay 6: Irradiator & Shielded Assay Room', shortName: 'Bay 6', category: 'Irradiation' },
    ]),
    adjacencies: [
      { from: 'BAY-1', to: 'BAY-2', barrier: 'Shared vapor exhaust duct & bulkhead' },
      { from: 'BAY-1', to: 'BAY-4', barrier: 'Interlocked VHP decontamination airlock' },
      { from: 'BAY-2', to: 'BAY-3', barrier: 'Utility chase & steam isolation wall' },
      { from: 'BAY-2', to: 'BAY-5', barrier: 'Service corridor access doors' },
      { from: 'BAY-3', to: 'BAY-6', barrier: 'Shielded feeder conduit wall' },
      { from: 'BAY-4', to: 'BAY-5', barrier: 'Equipment pass-through airlock' },
      { from: 'BAY-5', to: 'BAY-6', barrier: 'Lead-lined irradiator corridor' },
    ],
    hazards: [
      { id: 'HOT_WORK', label: 'Steam / Brazing Hot Work', code: 'HW' },
      { id: 'FLAMMABLE_VENT', label: 'VHP / Solvent Vapor Purge', code: 'FV' },
      { id: 'CONFINED_SPACE', label: 'HEPA Plenum Entry', code: 'CS' },
      { id: 'HIGH_VOLTAGE', label: 'ATS / Critical Power LOTO', code: 'HV' },
      { id: 'OVERHEAD_LIFT', label: 'Bioreactor Hoist Move', code: 'OL' },
      { id: 'RADIATION_NDT', label: 'Irradiator Source Exposure', code: 'RN' },
    ],
  },
});

export function getPresetList() {
  return Object.values(INDUSTRY_PRESETS).map((p) => ({
    id: p.id,
    industry: p.industry,
    siteName: p.siteName,
  }));
}

export function createDefaultSiteConfig(projectKey = 'OPS', presetId = 'CLEANROOM_PROPULSION') {
  const preset = INDUSTRY_PRESETS[presetId] || INDUSTRY_PRESETS.CLEANROOM_PROPULSION;
  return {
    projectKey,
    presetId: preset.id,
    industry: preset.industry,
    siteName: preset.siteName,
    envelopeLabel: preset.envelopeLabel,
    zones: preset.zones.map((z) => ({ ...z })),
    adjacencies: preset.adjacencies.map((e) => ({ ...e })),
    hazards: preset.hazards.map((h) => ({ ...h })),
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
      summary: '[PTW] Cryo Manifold Solvent Purge & Line Venting (Bay 1)',
      description: 'Controlled nitrogen purge and isopropyl solvent line venting on Cryo Manifold B1-04.',
      zoneId: 'BAY-1',
      hazardClass: 'FLAMMABLE_VENT',
      startTime: iso(13, 0),
      endTime: iso(16, 0),
      contractor: 'CryoOps Field Team A',
    },
    {
      seedId: 'PTW-2',
      summary: '[PTW] TIG Structural Frame Welding on Support Cradle (Bay 2)',
      description: 'High-amperage TIG welding on actuator mount frame in Fabrication Bay 2.',
      zoneId: 'BAY-2',
      hazardClass: 'HOT_WORK',
      startTime: iso(14, 0),
      endTime: iso(16, 30),
      contractor: 'FabWorks Mechanical',
    },
    {
      seedId: 'PTW-3',
      summary: '[PTW] 13.8kV Main Busbar Breaker Calibration LOTO (Bay 3)',
      description: 'Primary substation switchgear lockout/tagout and relay calibration.',
      zoneId: 'BAY-3',
      hazardClass: 'HIGH_VOLTAGE',
      startTime: iso(15, 0),
      endTime: iso(17, 30),
      contractor: 'GridSafe Electrical',
    },
    {
      seedId: 'PTW-4',
      summary: '[PTW] 12-Ton Cryo Vessel Gantry Lift (Bay 5)',
      description: 'Overhead bridge crane rigging to relocate pressure vessel from staging to Bay 6 transfer rail.',
      zoneId: 'BAY-5',
      hazardClass: 'OVERHEAD_LIFT',
      startTime: iso(10, 0),
      endTime: iso(12, 30),
      contractor: 'Apex Heavy Rigging',
    },
    {
      seedId: 'PTW-5',
      summary: '[PTW] Weld Seam Gamma Radiography NDT (Bay 6)',
      description: 'Ir-192 radiographic weld inspection on propulsion nozzle housing inside Bay 6 test cell.',
      zoneId: 'BAY-6',
      hazardClass: 'RADIATION_NDT',
      startTime: iso(11, 0),
      endTime: iso(13, 0),
      contractor: 'NDT Integrity Labs',
    },
    {
      seedId: 'PTW-6',
      summary: '[PTW] HEPA Plenum Confined Space Filter Swap (Bay 4)',
      description: 'Scheduled confined-space airlock entry to replace ISO-5 cleanroom ceiling HEPA filters.',
      zoneId: 'BAY-4',
      hazardClass: 'CONFINED_SPACE',
      startTime: iso(16, 30),
      endTime: iso(18, 30),
      contractor: 'CleanAir Specialists',
    },
  ];
}
