// Geometry Lab · standalone browser workspace.
// Imports the engine bridge lazily so the UI still works (local measurements
// and lesson checks) if ./engine.js is unavailable.

import {
  loadWorkspace, saveWorkspace, createProject, normalizeProject, exportGeomCedr, importGeomCedr,
  normalizeCatalog, normalizeSolveResult, normalizeAgentResult, normalizeScene, normalizeDeps, normalizeAnnotations,
  deleteFromModel, renameModel, pruneModel, nextObjectId, nextPointId, preferredPointId,
  parseEngineJson, prettyBlock, entryText
} from './storage.js'

import {
  GeometryCanvas, computeGeometry, materializeScene, intersectObjects, transformXY, localFacts,
  describeDep, segmentInfo, circleInfo, polygonInfo, measureAngleDeg, evaluateLessonCheck,
  evaluateLessonSteps, geometryCorpus, fmt, clean
} from './canvas.js'

// ------------------------------------------------------------------ tools

const ICONS = {
  select: '<path d="M5 3l10 6-4 1.4L9 15z"/>',
  point: '<circle cx="10" cy="10" r="2.6" fill="currentColor" stroke="none"/><path d="M10 2v3M10 15v3M2 10h3M15 10h3"/>',
  segment: '<path d="M4.5 15.5L15.5 4.5"/><circle cx="4.5" cy="15.5" r="1.8" fill="currentColor"/><circle cx="15.5" cy="4.5" r="1.8" fill="currentColor"/>',
  line: '<path d="M2 14.5L18 5.5"/><circle cx="6.5" cy="12" r="1.5" fill="currentColor"/><circle cx="13.5" cy="8" r="1.5" fill="currentColor"/>',
  circle: '<circle cx="10" cy="10" r="6.4"/><circle cx="10" cy="10" r="1.7" fill="currentColor"/><path d="M10 10l6.2-1.6" opacity=".55"/>',
  polygon: '<path d="M10 3L17 8.5 14 16H6L3 8.5z"/>',
  midpoint: '<path d="M4 15L16 5"/><circle cx="4" cy="15" r="1.6" fill="currentColor"/><circle cx="16" cy="5" r="1.6" fill="currentColor"/><circle cx="10" cy="10" r="2.3"/>',
  intersection: '<path d="M3 4l14 12M17 4L3 16"/><circle cx="10" cy="10" r="2.1" fill="currentColor"/>',
  perpendicular: '<path d="M3 15h14M10 15V4"/><path d="M10 12h3v3"/>',
  parallel: '<path d="M5 7l10-3M5 16l10-3"/>',
  angle: '<path d="M4 16h13M4 16L15 5"/><path d="M10.5 16a6.5 6.5 0 0 0-2-4.6"/>',
  reflect: '<path d="M10 2.5v15" stroke-dasharray="2 2"/><path d="M7 6L3 10l4 4M13 6l4 4-4 4"/>',
  rotate: '<path d="M16 10a6 6 0 1 1-2.1-4.6"/><path d="M16 3v4h-4"/>',
  translate: '<rect x="3" y="11" width="6" height="6" rx="1"/><path d="M11 6h6M14 3l3 3-3 3"/>',
  delete: '<path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10M9 9v4M11 9v4"/>'
}

const TOOLS = [
  { id: 'select', key: 'v', label: 'Select', name: 'Select / Drag' },
  { id: 'point', key: 'p', label: 'Point', name: 'Point' },
  { id: 'segment', key: 's', label: 'Segment', name: 'Segment' },
  { id: 'line', key: 'l', label: 'Line', name: 'Line' },
  { id: 'circle', key: 'c', label: 'Circle', name: 'Circle' },
  { id: 'polygon', key: 'g', label: 'Polygon', name: 'Polygon' },
  { id: 'midpoint', key: 'm', label: 'Midpoint', name: 'Midpoint' },
  { id: 'intersection', key: 'i', label: 'Intersect', name: 'Intersection' },
  { id: 'perpendicular', key: 'n', label: 'Perp.', name: 'Perpendicular' },
  { id: 'parallel', key: 'r', label: 'Parallel', name: 'Parallel' },
  { id: 'angle', key: 'a', label: 'Angle', name: 'Angle' },
  { id: 'reflect', key: 'f', label: 'Reflect', name: 'Reflect' },
  { id: 'rotate', key: 't', label: 'Rotate', name: 'Rotate' },
  { id: 'translate', key: 'y', label: 'Translate', name: 'Translate' },
  { id: 'delete', key: 'x', label: 'Delete', name: 'Delete' }
]
const TOOL_KEYS = Object.fromEntries(TOOLS.map(tool => [tool.key, tool.id]))
const TOOL_BY_ID = Object.fromEntries(TOOLS.map(tool => [tool.id, tool]))

const TOOL_HINTS = {
  select: 'Select: click an object, drag free points to move them, drag empty space to pan.',
  point: 'Point: click the grid to place a free point. Snaps to existing points, grid and shapes.',
  segment: 'Segment: click two points (or click empty space to create them).',
  line: 'Line: click two points; the line extends infinitely in both directions.',
  circle: 'Circle: click the center, then a point on the circle to set the radius.',
  polygon: 'Polygon: click points around the shape; click the first point, press Enter, or double-click to close.',
  midpoint: 'Midpoint: click two points to construct their midpoint.',
  intersection: 'Intersection: click two objects (segment, line or circle) to mark where they meet.',
  perpendicular: 'Perpendicular: click a line or segment, then click the point the perpendicular passes through.',
  parallel: 'Parallel: click a line or segment, then click the point the parallel passes through.',
  angle: 'Angle: click three points — a point on the first ray, the vertex, then a point on the second ray.',
  reflect: 'Reflect: click a point or shape to select it, choose a mirror line, then Apply.',
  rotate: 'Rotate: click a point or shape to select it, choose center and angle, then Apply.',
  translate: 'Translate: click a point or shape to select it, enter dx and dy, then Apply.',
  delete: 'Delete: click any object to remove it (dependents go too). Delete key removes the selection.'
}

const TRANSFORM_DEFAULTS = { axis: 'x', center: 'origin', angle: '90', dx: '1', dy: '1' }

// ------------------------------------------------------------------ lesson starters & worked examples

const M = (points = [], segments = [], lines = [], circles = [], polygons = [], deps = {}, annotations = []) => ({
  scene: { points, segments, lines, circles, polygons },
  deps: { points: {}, lines: {}, circles: {}, ...(deps.points ? { points: deps.points } : {}), ...(deps.lines ? { lines: deps.lines } : {}), ...(deps.circles ? { circles: deps.circles } : {}) },
  annotations
})
const P = (id, x, y) => ({ id, x, y })
const SG = (id, a, b) => ({ id, a, b })
const LN = (id, a, b) => ({ id, a, b })
const CI = (id, center, r) => ({ id, center, r })
const PG = (id, ...points) => ({ id, points })

// Catalog ids may use the engine's short aliases; local setups and checks are
// keyed by the canonical lesson ids.
export const LESSON_ALIASES = {
  'equilateral': 'equilateral-triangle',
  'parallel-perpendicular': 'parallel-through-point',
  'circle-three-points': 'circumcenter',
  'thales': 'thales-circle',
  'pythagorean': 'pythagorean-squares',
  'transformations': 'rigid-motions',
  'coordinate-geometry': 'coordinate-distance-midpoint'
}

export const LESSON_CHECKS = {
  'equilateral-triangle': { description: 'All three side lengths AB, AC and BC are equal within measurement tolerance.', type: 'equal-length', params: { segments: ['AB', 'AC', 'BC'] } },
  'perpendicular-bisector': { description: 'Line CD passes through the midpoint of AB and is perpendicular to AB.', type: 'perpendicular-bisector', params: { segment: ['A', 'B'], line: ['C', 'D'] } },
  'angle-bisector': { description: 'Point P on the bisector is equidistant from both rays of the angle.', type: 'angle-bisector', params: { vertex: 'V', point: 'P', ray1: 'A', ray2: 'B' } },
  'parallel-through-point': { description: 'A line through P is parallel to AB and another line through P is perpendicular to AB.', type: 'parallel-perpendicular', params: { base: ['A', 'B'], point: 'P' } },
  'triangle-angle-sum': { description: 'The three interior angles at A, B and C add to 180 degrees.', type: 'angle-sum', params: { angles: ['A', 'B', 'C'], expected: 180 } },
  'triangle-midsegment': { description: 'D and E are midpoints of AC and BC, DE is parallel to AB, and DE = AB / 2.', type: 'midsegment', params: { base: ['A', 'B'], third: 'C', mid1: 'D', mid2: 'E' } },
  'coordinate-distance-midpoint': { description: 'M is the exact midpoint of AB; use the formula M = ((Ax+Bx)/2, (Ay+By)/2) and check the distance and slope.', type: 'midpoint', params: { segment: ['A', 'B'], point: 'M' } },
  'coordinate-slope-parallel-perpendicular': { description: 'The two segments meet at a right angle.', type: 'perpendicular', params: { segments: ['AB', 'CD'] } },
  'pythagorean-squares': { description: 'The area of the square on leg a plus the area on leg b equals the area on hypotenuse c.', type: 'pythagoras', params: { legs: ['a', 'b'], hypotenuse: 'c' } },
  'similar-triangles': { description: 'The ratios DE/AB, EF/BC and FD/CA are all equal, so the triangles are similar.', type: 'similar', params: { pairs: [['AB', 'DE'], ['BC', 'EF'], ['CA', 'FD']] } },
  'thales-circle': { description: 'P lies on the circle with diameter AB and angle APB is 90 degrees.', type: 'thales', params: { diameter: ['A', 'B'], point: 'P' } },
  'circumcenter': { description: 'O is the same distance from vertices A, B and C, so one circle passes through all three.', type: 'equal-distance', params: { center: 'O', points: ['A', 'B', 'C'] } },
  'centroid': { description: 'G equals the average of the three vertices, and lies on all three medians.', type: 'centroid', params: { triangle: ['A', 'B', 'C'], point: 'G' } },
  'orthocenter': { description: 'AH is perpendicular to BC, BH to CA and CH to AB.', type: 'orthocenter', params: { triangle: ['A', 'B', 'C'], point: 'H' } },
  'inscribed-angle': { description: 'Inscribed angles ACB and ADB subtend the same chord and are equal.', type: 'equal-angle', params: { angles: ['ACB', 'ADB'] } },
  'reflection': { description: 'For each vertex pair, the midpoint lies on the mirror line and the connecting segment is perpendicular to it.', type: 'reflection', params: { axis: ['P', 'Q'], pairs: [['A', "A'"], ['B', "B'"], ['C', "C'"]] } },
  'rigid-motions': { description: 'Reflection, rotation and translation all preserve every pairwise distance.', type: 'isometry-sets', params: { sets: [['A', 'B', 'C'], ['A1', 'B1', 'C1'], ['A2', 'B2', 'C2'], ['A3', 'B3', 'C3']] } },
  'area-decomposition': { description: 'The sum of the piece areas equals the area of the whole shape.', type: 'area-sum', params: { parts: ['T1', 'T2'], whole: 'R' } },
  'locus-equidistant': { description: 'Every point P, Q and R is the same distance from O.', type: 'equal-distance', params: { center: 'O', points: ['P', 'Q', 'R'] } },
  'triangle-centers': { description: 'G is the centroid, O is equidistant from the vertices, I is equidistant from the sides and H is the orthocenter.', type: 'triangle-centers', params: { triangle: ['A', 'B', 'C'], centroid: 'G', circumcenter: 'O', incenter: 'I', orthocenter: 'H' } }
}

export const LESSON_SETUPS = {
  'equilateral-triangle': {
    start: M([P('A', 0, 0), P('B', 4, 0)], [SG('s1', 'A', 'B')]),
    example: M(
      [P('A', 0, 0), P('B', 4, 0)],
      [SG('s1', 'A', 'B'), SG('s2', 'A', 'C'), SG('s3', 'B', 'C')],
      [], [CI('c1', 'A', 4), CI('c2', 'B', 4)],
      [],
      { points: { C: { type: 'intersection', of: ['c1', 'c2'], branch: 1 } }, circles: { c1: { type: 'circle', center: 'A', through: 'B' }, c2: { type: 'circle', center: 'B', through: 'A' } } }
    )
  },
  'perpendicular-bisector': {
    start: M([P('A', -4, 0), P('B', 4, 0)], [SG('s1', 'A', 'B')]),
    example: M(
      [P('A', -4, 0), P('B', 4, 0)],
      [SG('s1', 'A', 'B')],
      [LN('l1', 'C', 'D')],
      [CI('c1', 'A', 8), CI('c2', 'B', 8)],
      [],
      {
        points: {
          C: { type: 'intersection', of: ['c1', 'c2'], branch: 0 },
          D: { type: 'intersection', of: ['c1', 'c2'], branch: 1 }
        },
        circles: { c1: { type: 'circle', center: 'A', through: 'B' }, c2: { type: 'circle', center: 'B', through: 'A' } }
      }
    )
  },
  'angle-bisector': {
    start: M([P('V', 0, 0), P('A', 4, 0), P('B', 0, 4)], [SG('s1', 'V', 'A'), SG('s2', 'V', 'B')]),
    example: M(
      [P('V', 0, 0), P('A', 4, 0), P('B', 0, 4), P('D', 2, 2), P('P', 1, 1)],
      [SG('s1', 'V', 'A'), SG('s2', 'V', 'B'), SG('s3', 'A', 'B'), SG('s4', 'V', 'P')]
    )
  },
  'parallel-through-point': {
    start: M([P('A', 0, 0), P('B', 4, 0), P('P', 0, 3)], [], [LN('l', 'A', 'B')]),
    example: M(
      [P('A', 0, 0), P('B', 4, 0), P('P', 0, 3)],
      [], [LN('l', 'A', 'B')],
      [],
      [],
      { lines: { par: { type: 'parallel', ref: 'l', through: 'P' }, perp: { type: 'perpendicular', ref: 'l', through: 'P' } } }
    )
  },
  'triangle-angle-sum': {
    start: M([P('A', -2, 0), P('B', 2, 0), P('C', 0, 2.5)], [], [], [], [PG('g1', 'A', 'B', 'C')]),
    example: M([P('A', -2, 0), P('B', 2, 0), P('C', 0, 2.5)], [], [], [], [PG('g1', 'A', 'B', 'C')])
  },
  'triangle-midsegment': {
    start: M([P('A', -2, 0), P('B', 2, 0), P('C', 0, 2.5)], [SG('s1', 'A', 'B')]),
    example: M(
      [P('A', -2, 0), P('B', 2, 0), P('C', 0, 2.5)],
      [SG('s1', 'A', 'B'), SG('s2', 'D', 'E')],
      [],
      [],
      [],
      { points: { D: { type: 'midpoint', a: 'A', b: 'C' }, E: { type: 'midpoint', a: 'B', b: 'C' } } }
    )
  },
  'coordinate-distance-midpoint': {
    start: M([P('A', -2, 1), P('B', 6, 5)], [SG('s1', 'A', 'B')]),
    example: M(
      [P('A', -2, 1), P('B', 6, 5)],
      [SG('s1', 'A', 'B')],
      [],
      [],
      [],
      { points: { M: { type: 'midpoint', a: 'A', b: 'B' } } }
    )
  },
  'coordinate-slope-parallel-perpendicular': {
    start: M([P('A', 0, 0), P('B', 1, 2)], [SG('s1', 'A', 'B')]),
    example: M(
      [P('A', 0, 0), P('B', 1, 2), P('C', 0, 3), P('D', 2, 2)],
      [SG('s1', 'A', 'B'), SG('s2', 'C', 'D')]
    )
  },
  'pythagorean-squares': {
    start: M(
      [P('A', 0, 0), P('B', 3, 0), P('C', 0, 4)],
      [SG('s1', 'A', 'B'), SG('s2', 'A', 'C'), SG('s3', 'B', 'C')],
      [], [], [PG('g1', 'A', 'B', 'C')]
    ),
    example: M(
      [P('A', 0, 0), P('B', 3, 0), P('C', 0, 4), P('D', 3, -3), P('E', 0, -3), P('F', -4, 4), P('G', -4, 0), P('H', 4, 7), P('I', 7, 3)],
      [SG('s1', 'A', 'B'), SG('s2', 'A', 'C'), SG('s3', 'B', 'C')],
      [], [],
      [PG('g1', 'A', 'B', 'C'), PG('a', 'A', 'B', 'D', 'E'), PG('b', 'A', 'C', 'F', 'G'), PG('c', 'B', 'C', 'H', 'I')]
    )
  },
  'similar-triangles': {
    start: M(
      [P('A', 0, 0), P('B', 4, 0), P('C', 0, 3)],
      [SG('s1', 'A', 'B'), SG('s2', 'B', 'C'), SG('s3', 'C', 'A')],
      [], [], [PG('g1', 'A', 'B', 'C')]
    ),
    example: M(
      [P('A', 0, 0), P('B', 4, 0), P('C', 0, 3), P('D', 0, 0), P('E', 8, 0), P('F', 0, 6)],
      [SG('s1', 'A', 'B'), SG('s2', 'B', 'C'), SG('s3', 'C', 'A'), SG('s4', 'D', 'E'), SG('s5', 'E', 'F'), SG('s6', 'F', 'D')],
      [], [], [PG('g1', 'A', 'B', 'C'), PG('g2', 'D', 'E', 'F')]
    )
  },
  'thales-circle': {
    start: M(
      [P('O', 0, 0), P('A', -5, 0), P('B', 5, 0)],
      [SG('s1', 'A', 'B')],
      [], [CI('c1', 'O', 5)], [],
      { circles: { c1: { type: 'circle', center: 'O', through: 'A' } } }
    ),
    example: M(
      [P('O', 0, 0), P('A', -5, 0), P('B', 5, 0), P('P', 3, 4)],
      [SG('s1', 'A', 'B'), SG('s2', 'P', 'A'), SG('s3', 'P', 'B')],
      [], [CI('c1', 'O', 5)], [],
      { circles: { c1: { type: 'circle', center: 'O', through: 'A' } } }
    )
  },
  'circumcenter': {
    start: M(
      [P('A', 0, 0), P('B', 4, 0), P('C', 0, 3)],
      [SG('s1', 'A', 'B'), SG('s2', 'B', 'C'), SG('s3', 'C', 'A')],
      [], [], [PG('g1', 'A', 'B', 'C')]
    ),
    example: M(
      [P('A', 0, 0), P('B', 4, 0), P('C', 0, 3)],
      [SG('s1', 'A', 'B'), SG('s2', 'B', 'C'), SG('s3', 'C', 'A')],
      [], [CI('c1', 'O', 2.5)], [PG('g1', 'A', 'B', 'C')],
      {
        points: { O: { type: 'midpoint', a: 'B', b: 'C' } },
        circles: { c1: { type: 'circle', center: 'O', through: 'A' } }
      }
    )
  },
  'centroid': {
    start: M([P('A', -2, 0), P('B', 2, 0), P('C', 0, 3)], [], [], [], [PG('g1', 'A', 'B', 'C')]),
    example: M(
      [P('A', -2, 0), P('B', 2, 0), P('C', 0, 3), P('G', 0, 1)],
      [SG('s1', 'A', 'G'), SG('s2', 'B', 'G'), SG('s3', 'C', 'G')],
      [], [], [PG('g1', 'A', 'B', 'C')]
    )
  },
  'orthocenter': {
    start: M([P('A', -2, 0), P('B', 2, 0), P('C', 0, 3)], [SG('s1', 'A', 'B'), SG('s2', 'B', 'C'), SG('s3', 'C', 'A')]),
    example: M(
      [P('A', -2, 0), P('B', 2, 0), P('C', 0, 3), P('H', 0, 1.3333333333)],
      [SG('s1', 'A', 'B'), SG('s2', 'B', 'C'), SG('s3', 'C', 'A'), SG('s4', 'A', 'H'), SG('s5', 'B', 'H'), SG('s6', 'C', 'H')]
    )
  },
  'inscribed-angle': {
    start: M([P('O', 0, 0), P('A', -2, 0), P('B', 2, 0)], [], [], [CI('c1', 'O', 2)], [], { circles: { c1: { type: 'circle', center: 'O', through: 'A' } } }),
    example: M(
      [P('O', 0, 0), P('A', -2, 0), P('B', 2, 0), P('C', 0, 2), P('D', 1.2, 1.6)],
      [SG('s1', 'A', 'C'), SG('s2', 'B', 'C'), SG('s3', 'A', 'D'), SG('s4', 'B', 'D')],
      [], [CI('c1', 'O', 2)], [],
      { circles: { c1: { type: 'circle', center: 'O', through: 'A' } } }
    )
  },
  'reflection': {
    start: M([P('P', -1, -2), P('Q', -1, 3), P('A', 1, 0), P('B', 3, 0), P('C', 2, 2)], [], [LN('l1', 'P', 'Q')], [], [PG('g1', 'A', 'B', 'C')]),
    example: M(
      [P('P', -1, -2), P('Q', -1, 3), P('A', 1, 0), P('B', 3, 0), P('C', 2, 2), P("A'", -3, 0), P("B'", -5, 0), P("C'", -4, 2)],
      [], [LN('l1', 'P', 'Q')], [], [PG('g1', 'A', 'B', 'C'), PG('g2', "A'", "B'", "C'")]
    )
  },
  'rigid-motions': {
    start: M(
      [P('O', 0, 0), P('Y', 0, 1), P('A', 1, 0), P('B', 4, 0), P('C', 1, 3)],
      [SG('s1', 'A', 'B'), SG('s2', 'B', 'C'), SG('s3', 'C', 'A')],
      [LN('yaxis', 'O', 'Y')], [], [PG('g1', 'A', 'B', 'C')]
    ),
    example: M(
      [P('O', 0, 0), P('Y', 0, 1), P('A', 1, 0), P('B', 4, 0), P('C', 1, 3)],
      [SG('s1', 'A', 'B'), SG('s2', 'B', 'C'), SG('s3', 'C', 'A')],
      [LN('yaxis', 'O', 'Y')], [],
      [PG('g1', 'A', 'B', 'C'), PG('g2', 'A1', 'B1', 'C1'), PG('g3', 'A2', 'B2', 'C2'), PG('g4', 'A3', 'B3', 'C3')],
      {
        points: {
          A1: { type: 'reflect', src: 'A', axis: { kind: 'line', id: 'yaxis' } },
          B1: { type: 'reflect', src: 'B', axis: { kind: 'line', id: 'yaxis' } },
          C1: { type: 'reflect', src: 'C', axis: { kind: 'line', id: 'yaxis' } },
          A2: { type: 'rotate', src: 'A', center: null, angle: 90 },
          B2: { type: 'rotate', src: 'B', center: null, angle: 90 },
          C2: { type: 'rotate', src: 'C', center: null, angle: 90 },
          A3: { type: 'translate', src: 'A', dx: 2, dy: 5 },
          B3: { type: 'translate', src: 'B', dx: 2, dy: 5 },
          C3: { type: 'translate', src: 'C', dx: 2, dy: 5 }
        }
      }
    )
  },
  'area-decomposition': {
    start: M([P('A', 0, 0), P('B', 4, 0), P('C', 4, 3), P('D', 0, 3)], [], [], [], [PG('R', 'A', 'B', 'C', 'D')]),
    example: M(
      [P('A', 0, 0), P('B', 4, 0), P('C', 4, 3), P('D', 0, 3)],
      [], [], [], [PG('R', 'A', 'B', 'C', 'D'), PG('T1', 'A', 'B', 'C'), PG('T2', 'A', 'C', 'D')]
    )
  },
  'locus-equidistant': {
    start: M([P('O', 0, 0), P('A', -2, 0), P('B', 2, 0)], [SG('s1', 'A', 'B')]),
    example: M(
      [P('O', 0, 0), P('P', 2, 0), P('Q', 0, 2), P('R', -2, 0)],
      [], [], [CI('c1', 'O', 2)], [],
      { circles: { c1: { type: 'circle', center: 'O', through: 'P' } } }
    )
  },
  'triangle-centers': {
    start: M(
      [P('A', 0, 0), P('B', 6, 0), P('C', 0, 8)],
      [SG('s1', 'A', 'B'), SG('s2', 'B', 'C'), SG('s3', 'C', 'A')],
      [], [], [PG('g1', 'A', 'B', 'C')]
    ),
    example: M(
      [P('A', 0, 0), P('B', 6, 0), P('C', 0, 8), P('G', 2, 2.6666666667), P('O', 3, 4), P('I', 2, 2), P('H', 0, 0)],
      [SG('s1', 'A', 'B'), SG('s2', 'B', 'C'), SG('s3', 'C', 'A')],
      [], [], [PG('g1', 'A', 'B', 'C')]
    )
  }
}

// ------------------------------------------------------------------ helpers

const $ = id => document.getElementById(id)
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
const cap = text => String(text || '').charAt(0).toUpperCase() + String(text || '').slice(1)
const emptySolve = () => ({ ok: true, points: [], derived: [], measures: [], facts: [], issues: [] })

const state = {
  workspace: null,
  project: null,
  geom: null,
  solve: emptySolve(),
  selection: null,
  tool: 'select',
  previousTool: 'select',
  draft: null,
  drag: null,
  snap: true,
  catalog: { tools: [], modes: [], theorems: [], lessons: [], identities: [] },
  catalogError: '',
  lessonHintIndex: 0,
  theoremQuery: '',
  history: [],
  historyIndex: 0,
  transformOpts: { ...TRANSFORM_DEFAULTS },
  engineModule: undefined,
  engineLoadingModule: null,
  engineMissing: false,
  engineReady: false,
  engineError: '',
  solveTimer: null,
  solveRev: 0,
  solving: false,
  solveQueued: false,
  saveTimer: null,
  symbolic: { query: '', text: '', kind: 'info' },
  symbolicRev: 0,
  symbolicUnsupported: false,
  agent: { transcript: [], answer: '', pending: null, pendingText: '', preview: null, previewText: '', planText: '', auditRaw: null, busy: false, session: null, workspace: null },
  lessonView: 'list'
}

let canvas = null

// ------------------------------------------------------------------ engine bridge

async function getEngine() {
  if (state.engineModule !== undefined) return state.engineModule
  if (state.engineLoadingModule) return state.engineLoadingModule
  state.engineLoadingModule = import('./engine.js').then(mod => {
    state.engineModule = mod && typeof mod.callEngine === 'function' ? mod : null
    state.engineMissing = !state.engineModule
    return state.engineModule
  }).catch(() => {
    state.engineModule = null
    state.engineMissing = true
    return null
  }).finally(() => { updateEngineBadge() })
  return state.engineLoadingModule
}

async function engineCall(command, ...args) {
  const mod = await getEngine()
  if (!mod) throw Error('engine-missing')
  return mod.callEngine(command, ...args)
}

function updateEngineBadge() {
  const badge = $('engineBadge')
  if (!badge) return
  let text = 'Connecting engine…'
  let cls = ''
  let title = 'Loading the geometry engine.'
  if (state.engineMissing || state.engineModule === null) {
    text = 'Local mode'
    cls = 'warn'
    title = 'The geometry engine is not loaded. Local measurements and lesson checks stay active.'
  } else if (state.engineError) {
    text = 'Engine issue'
    cls = 'err'
    title = state.engineError
  } else if (state.engineReady) {
    text = 'Engine ready'
    cls = 'ok'
    title = 'Geometry engine connected'
  }
  badge.textContent = text
  badge.className = 'badge' + (cls ? ' ' + cls : '')
  badge.title = title
}

function scheduleSolve(delay = 45) {
  if (!state.project) return
  clearTimeout(state.solveTimer)
  state.solveTimer = setTimeout(() => { solveNow() }, delay)
}

async function solveNow() {
  if (!state.project) return
  if (state.solving) { state.solveQueued = true; return }
  const revision = ++state.solveRev
  if (state.engineMissing || state.engineModule === null) {
    state.solve = emptySolve()
    state.engineReady = false
    state.engineError = state.engineMissing ? 'The geometry engine is not loaded. Showing local measurements and lesson checks.' : ''
    applySolveToUI()
    return
  }
  state.solving = true
  const scene = currentEngineScene()
  try {
    const raw = await engineCall('solve', JSON.stringify(scene))
    if (revision !== state.solveRev) return
    const result = normalizeSolveResult(raw)
    state.solve = result
    state.engineReady = true
    state.engineError = ''
    applySolveToUI()
  } catch (err) {
    if (revision !== state.solveRev) return
    state.solve = emptySolve()
    state.engineReady = false
    state.engineError = state.engineMissing
      ? 'The geometry engine is not loaded. Showing local measurements and lesson checks.'
      : (err && err.message ? err.message : 'The geometry engine could not solve this scene.')
    applySolveToUI()
  } finally {
    state.solving = false
    if (state.solveQueued) {
      state.solveQueued = false
      scheduleSolve(0)
    }
  }
}

function engineExtraDrawables() {
  const geom = state.geom
  const raw = (state.solve.raw && typeof state.solve.raw === 'object') ? state.solve.raw : {}
  const derived = [...(state.solve.derived || [])]
  const resultPoints = new Map()
  for (const p of state.solve.points || []) {
    if (p && p.id) resultPoints.set(p.id, p)
    if (!p || !p.id || geom.pointMap.has(p.id) || p.id.startsWith('__geom_')) continue
    if (!derived.some(d => d.kind === 'point' && d.id === p.id)) {
      derived.push({ kind: 'point', id: p.id, label: p.id, x: p.x, y: p.y })
    }
  }
  const resolveCenter = circle => {
    if (Number.isFinite(Number(circle.centerX)) && Number.isFinite(Number(circle.centerY))) {
      return { x: Number(circle.centerX), y: Number(circle.centerY) }
    }
    const p = resultPoints.get(circle.center) || geom.pointMap.get(circle.center)
    return p ? { x: p.x, y: p.y } : null
  }
  for (const circle of Array.isArray(raw.circles) ? raw.circles : []) {
    if (!circle || !circle.id || geom.circleMap.has(circle.id)) continue
    const center = resolveCenter(circle)
    const r = Number(circle.r ?? circle.radius)
    if (center && Number.isFinite(r) && r > 0 && !derived.some(d => d.kind === 'circle' && d.id === circle.id)) {
      derived.push({ kind: 'circle', id: circle.id, center, r })
    }
  }
  for (const line of Array.isArray(raw.lines) ? raw.lines : []) {
    if (!line || !line.id || geom.lineMap.has(line.id)) continue
    let a = null, b = null
    if (Number.isFinite(Number(line.px)) && Number.isFinite(Number(line.py)) && (line.dx !== undefined || line.dy !== undefined)) {
      a = { x: Number(line.px), y: Number(line.py) }
      b = { x: Number(line.px) + Number(line.dx || 0), y: Number(line.py) + Number(line.dy || 0) }
    }
    if (a && b && !derived.some(d => d.kind === 'line' && d.id === line.id)) {
      derived.push({ kind: 'line', id: line.id, a, b })
    }
  }
  return derived
}

function applySolveToUI() {
  if (!canvas) return
  const derived = engineExtraDrawables()
  canvas.setDerived(derived)
  renderOrbitFacts()
  renderOrbitMeasures()
  renderOrbitIssues()
  updateLessonProgress()
  updateEngineBadge()
}

async function loadCatalog() {
  setCatalogStatus('Loading catalog from the geometry engine…')
  try {
    const raw = await engineCall('catalog')
    const catalog = normalizeCatalog(raw)
    state.catalog = catalog
    state.catalogError = ''
    state.engineReady = true
    state.engineError = ''
    const bits = []
    if (catalog.tools.length) bits.push(`${catalog.tools.length} tools`)
    if (catalog.modes.length) bits.push(`${catalog.modes.length} modes`)
    bits.push(`${catalog.lessons.length} lessons`, `${catalog.theorems.length} theorems`)
    setCatalogStatus('Engine catalog · ' + bits.join(' · '))
    renderLessonList()
    renderLessonDetail()
    renderTheorems()
    renderOrbitIdentities()
    updateLessonProgress()
    updateEngineBadge()
  } catch (err) {
    state.catalog = { tools: [], modes: [], theorems: [], lessons: [], identities: [] }
    state.catalogError = state.engineMissing
      ? 'The geometry engine is not available, so the lesson and theorem catalog could not load. Local measurements and checks stay active.'
      : (err && err.message ? err.message : 'Could not load the geometry catalog.')
    setCatalogStatus(state.catalogError, true)
    renderLessonList()
    renderLessonDetail()
    renderTheorems()
    renderOrbitIdentities()
    updateEngineBadge()
  }
}

function setCatalogStatus(text, isError = false) {
  const node = $('catalogStatus')
  node.innerHTML = ''
  const span = document.createElement('span')
  span.textContent = text
  node.append(span)
  if (isError) {
    node.classList.add('error')
    const retry = document.createElement('button')
    retry.type = 'button'
    retry.textContent = 'Retry'
    retry.title = 'Retry loading the engine catalog'
    retry.addEventListener('click', () => loadCatalog())
    node.append(' ', retry)
  } else node.classList.remove('error')
}

// ------------------------------------------------------------------ status & save

function setStatus(text, kind = 'info') {
  const node = $('statusMsg')
  if (!node) return
  node.textContent = text
  node.className = 'statusMsg' + (kind === 'error' ? ' error' : kind === 'ok' ? ' ok' : '')
}

function setToolHint(text) {
  const node = $('toolHint')
  if (node) node.textContent = text || ''
}

function setSaveState(text, isError = false) {
  const node = $('saveState')
  if (!node) return
  node.textContent = text
  node.className = 'saveState' + (isError ? ' error' : '')
}

function scheduleSave() {
  if (!state.workspace) return
  setSaveState('Saving…')
  clearTimeout(state.saveTimer)
  state.saveTimer = setTimeout(() => { saveNow() }, 350)
}

function saveNow() {
  if (!state.workspace || !state.project) return
  clearTimeout(state.saveTimer)
  state.saveTimer = null
  state.workspace.activeId = state.project.id
  try {
    saveWorkspace(state.workspace, localStorage)
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    setSaveState(`Saved locally · ${time}`)
  } catch (err) {
    setSaveState('Storage unavailable', true)
    setStatus('Could not save to this browser. Download an export to keep your construction. ' + (err && err.message ? err.message : ''), 'error')
  }
}

function touch() {
  if (!state.project) return
  state.project.updated = Date.now()
  state.workspace.activeId = state.project.id
  scheduleSave()
}

// ------------------------------------------------------------------ model refresh & history

function cloneModel(project = state.project) {
  return JSON.stringify({
    scene: project.scene, deps: project.deps, annotations: project.annotations,
    engineConstructions: Array.isArray(project.engineConstructions) ? project.engineConstructions : []
  })
}

function currentEngineScene() {
  const scene = materializeScene(state.geom)
  const extras = state.project && Array.isArray(state.project.engineConstructions) ? state.project.engineConstructions : []
  if (extras.length) scene.constructions = JSON.parse(JSON.stringify(extras))
  return scene
}

function applySnapshot(project, snapshot) {
  const data = JSON.parse(snapshot)
  project.scene = data.scene
  project.deps = data.deps
  project.annotations = data.annotations
  project.engineConstructions = Array.isArray(data.engineConstructions) ? data.engineConstructions : []
  pruneModel(project)
}

function resetHistory() {
  state.history = [cloneModel()]
  state.historyIndex = 0
  updateHistoryButtons()
}

function commitChange({ coalesce = false } = {}) {
  if (!state.project) return
  const snap = cloneModel()
  if (coalesce && state.historyIndex >= 0 && state.history.length > 1) {
    state.history[state.historyIndex] = snap
  } else {
    state.history = state.history.slice(0, state.historyIndex + 1)
    state.history.push(snap)
    state.historyIndex = state.history.length - 1
    if (state.history.length > 100) {
      state.history.shift()
      state.historyIndex--
    }
  }
  updateHistoryButtons()
}

function updateHistoryButtons() {
  const draftPending = !!(state.draft && state.draft.historyIndexBefore != null && state.historyIndex > state.draft.historyIndexBefore)
  const undoBtn = $('undoBtn'), redoBtn = $('redoBtn')
  if (undoBtn) undoBtn.disabled = state.historyIndex <= 0 && !draftPending
  if (redoBtn) redoBtn.disabled = state.historyIndex >= state.history.length - 1 || !!state.draft
}

function refreshModel({ solve = true, save = true, light = false } = {}) {
  if (!state.project) return
  pruneModel(state.project)
  state.geom = computeGeometry(state.project)
  if (canvas) {
    canvas.setGeom(state.geom)
    validateSelection()
    canvas.setSelection(state.selection)
  } else validateSelection()
  renderSelection()
  if (!light) {
    updateLessonProgress()
    if (!(state.solve.facts || []).length) renderOrbitFacts()
  }
  if (solve) scheduleSolve()
  if (save) touch()
  updateHistoryButtons()
}

// ------------------------------------------------------------------ selection & measurements

function validateSelection() {
  if (!state.selection || !state.geom) return
  const { kind, id } = state.selection
  const map = kind === 'point' ? state.geom.pointMap
    : kind === 'segment' ? state.geom.segmentMap
    : kind === 'line' ? state.geom.lineMap
    : kind === 'circle' ? state.geom.circleMap
    : kind === 'polygon' ? state.geom.polygonMap
    : kind === 'annotation' ? state.geom.annotationMap : null
  if (!map || !map.has(id)) state.selection = null
}

function setSelection(selection) {
  state.selection = selection || null
  if (canvas) canvas.setSelection(state.selection)
  renderSelection()
  if (['reflect', 'rotate', 'translate'].includes(state.tool)) updateTransformBar()
}

const KIND_LABELS = { point: 'Point', segment: 'Segment', line: 'Line', circle: 'Circle', polygon: 'Polygon', annotation: 'Angle' }

function selectionDetails(selection) {
  if (!selection || !state.geom) return null
  const g = state.geom
  const { kind, id } = selection
  if (kind === 'point') {
    const p = g.pointMap.get(id)
    if (!p) return null
    const items = [
      { label: 'Coordinates', value: `(${fmt(p.x)}, ${fmt(p.y)})` },
      { label: 'Type', value: p.dependent ? 'Dependent point' : p.fixed ? 'Fixed point' : 'Free point' }
    ]
    if (p.dependent && p.depDef) items.push({ label: 'Construction', value: describeDep(p.depDef) })
    items.push({ label: 'Distance from origin', value: fmt(Math.hypot(p.x, p.y)) })
    return { kind, id, title: `Point ${id}`, items }
  }
  if (kind === 'segment') {
    const s = g.segmentMap.get(id)
    if (!s) return null
    const info = segmentInfo(s.a, s.b)
    return {
      kind, id, title: `Segment ${id}`,
      items: [
        { label: 'Length', value: fmt(info.length) },
        { label: 'Slope', value: info.vertical ? 'undefined (vertical)' : fmt(info.slope) },
        { label: 'Midpoint', value: `(${fmt(info.midpoint.x)}, ${fmt(info.midpoint.y)})` },
        { label: 'Line equation', value: info.equation },
        { label: 'Endpoints', value: `${s.aId} → ${s.bId}` }
      ]
    }
  }
  if (kind === 'line') {
    const l = g.lineMap.get(id)
    if (!l) return null
    const info = segmentInfo(l.a, l.b)
    return {
      kind, id, title: `Line ${id}`,
      items: [
        { label: 'Equation', value: info.equation },
        { label: 'Slope', value: info.vertical ? 'undefined (vertical)' : fmt(info.slope) },
        { label: 'Definition', value: l.dep ? `${l.depType} to ${l.refId} through ${l.throughId}` : `through ${l.aId} and ${l.bId}` }
      ]
    }
  }
  if (kind === 'circle') {
    const c = g.circleMap.get(id)
    if (!c) return null
    const info = circleInfo(c)
    return {
      kind, id, title: `Circle ${id}`,
      items: [
        { label: 'Center', value: `${c.centerId} (${fmt(c.center.x)}, ${fmt(c.center.y)})` },
        { label: 'Radius', value: fmt(info.radius) },
        { label: 'Diameter', value: fmt(info.diameter) },
        { label: 'Circumference', value: fmt(info.circumference) },
        { label: 'Area', value: fmt(info.area) },
        { label: 'Equation', value: info.equation },
        { label: 'Definition', value: c.dep ? `center ${c.centerId} through ${c.throughId}` : 'fixed radius' }
      ]
    }
  }
  if (kind === 'polygon') {
    const gpoly = g.polygonMap.get(id)
    if (!gpoly) return null
    const info = polygonInfo(gpoly.points)
    return {
      kind, id, title: `Polygon ${id}`,
      items: [
        { label: 'Vertices', value: gpoly.pointIds.join(', ') },
        { label: 'Area', value: fmt(info.area) },
        { label: 'Perimeter', value: fmt(info.perimeter) },
        { label: 'Centroid', value: `(${fmt(info.centroid.x)}, ${fmt(info.centroid.y)})` }
      ]
    }
  }
  if (kind === 'annotation') {
    const a = g.annotationMap.get(id)
    if (!a) return null
    const deg = measureAngleDeg(a.a, a.b, a.c)
    return {
      kind, id, title: `Angle ${id}`,
      items: [
        { label: 'Measure', value: deg == null ? '—' : `${fmt(deg, 2)}°` },
        { label: 'Vertex', value: a.bId },
        { label: 'Rays', value: `${a.aId} → ${a.bId} → ${a.cId}` },
        { label: 'Supplement', value: deg == null ? '—' : `${fmt(180 - deg, 2)}°` }
      ]
    }
  }
  return null
}

function renderSelection() {
  const info = $('selectionInfo')
  const card = $('selectionCard')
  if (!info || !card) return
  const data = selectionDetails(state.selection)
  if (!data) {
    const g = state.geom
    const summary = g
      ? `${g.points.length} points · ${g.segments.length} segments · ${g.lines.length} lines · ${g.circles.length} circles · ${g.polygons.length} polygons`
      : ''
    info.innerHTML = `<span class="emptySelection">Select a point or shape to inspect it. Drag free points to watch measurements change live.</span>${summary ? `<span class="sceneSummary">${esc(summary)}</span>` : ''}`
    card.hidden = true
    card.innerHTML = ''
    return
  }
  info.innerHTML = `<strong class="selectionTitle">${esc(data.title)}</strong>` +
    data.items.map(item => `<span class="chip"><em>${esc(item.label)}</em>${esc(item.value)}</span>`).join('')
  card.hidden = false
  card.innerHTML = `
    <div class="selectionHead">
      <div><span class="selKind">${esc(KIND_LABELS[data.kind] || data.kind)}</span><strong>${esc(data.title)}</strong></div>
      <span class="pill">${esc(data.id)}</span>
    </div>
    <dl class="measureGrid">
      ${data.items.map(item => `<div><dt>${esc(item.label)}</dt><dd>${esc(item.value)}</dd></div>`).join('')}
    </dl>
    <form id="renameForm" class="renameForm" autocomplete="off">
      <label for="renameInput">Name</label>
      <div class="inlineForm">
        <input id="renameInput" type="text" value="${esc(data.id)}" maxlength="16" spellcheck="false" aria-label="New name for ${esc(data.title)}">
        <button type="submit" title="Rename this object (F2)">Rename</button>
      </div>
    </form>`
}

function renameSelection(newId) {
  if (!state.selection) return
  const trimmed = String(newId || '').trim()
  try {
    renameModel(state.project, state.selection.kind, state.selection.id, trimmed)
  } catch (err) {
    setStatus(err && err.message ? err.message : 'Could not rename this object.', 'error')
    return
  }
  const next = { kind: state.selection.kind, id: trimmed }
  commitChange()
  state.selection = next
  refreshModel()
  setStatus(`Renamed to ${trimmed}.`, 'ok')
}

// ------------------------------------------------------------------ orbit panel

function renderOrbitFacts() {
  const list = $('factsList'), source = $('factsSource'), count = $('factCount')
  if (!list) return
  const engineFacts = state.solve.facts || []
  const local = localFacts(state.geom)
  const usingLocal = engineFacts.length === 0
  const items = usingLocal ? local : engineFacts
  source.textContent = usingLocal ? (local.length ? 'local analysis' : '') : 'engine'
  count.textContent = usingLocal ? `${items.length} local` : `${items.length} fact${items.length === 1 ? '' : 's'}`
  if (!items.length) {
    list.innerHTML = '<li class="emptyItem">No facts yet. Place points or select a shape to see symbolic measurements.</li>'
    return
  }
  list.innerHTML = items.map(text => {
    const str = String(text)
    const receipt = /o\[\]o/.test(str)
    return `<li class="factItem${receipt ? ' receipt' : ''}">${receipt ? `<code>${esc(str)}</code>` : `<span>${esc(str)}</span>`}</li>`
  }).join('')
}

function renderOrbitIdentities() {
  const box = $('orbitIdentities'), list = $('orbitIdentitiesList')
  if (!box || !list) return
  const items = (state.catalog && state.catalog.identities) || []
  box.hidden = items.length === 0
  list.innerHTML = items.map(item => {
    const text = String(item)
    const receipt = /o\[\]o/.test(text)
    return `<li class="factItem receipt"><span class="receiptMark">o[]o</span>${receipt ? `<code>${esc(text)}</code>` : `<code>${esc(text)}</code>`}</li>`
  }).join('')
}

function renderOrbitMeasures() {
  const box = $('engineMeasures')
  if (!box) return
  const measures = state.solve.measures || []
  if (!measures.length) {
    box.innerHTML = '<p class="finePrint">No engine measures reported. The engine solves whenever the scene changes.</p>'
    return
  }
  box.innerHTML = `<ul class="measureList">${measures.map(item => `<li>${esc(String(item))}</li>`).join('')}</ul>`
}

function renderOrbitIssues() {
  const box = $('issuesBox'), list = $('issuesList')
  if (!box || !list) return
  const issues = [...(state.solve.issues || [])]
  if (state.engineError) issues.unshift(state.engineError)
  if (state.engineMissing && state.catalogError && !issues.includes(state.catalogError)) issues.push(state.catalogError)
  box.hidden = issues.length === 0
  list.innerHTML = issues.map(item => `<li>${esc(String(item))}</li>`).join('')
}

function renderSymbolicResult() {
  const box = $('symbolicResult')
  if (!box) return
  if (!state.symbolic.text) { box.hidden = true; box.innerHTML = ''; return }
  box.hidden = false
  box.className = 'symbolicResult ' + state.symbolic.kind
  box.innerHTML = `<div class="symbolicResultHead"><strong>Query</strong><span>${esc(state.symbolic.query)}</span><button type="button" data-symbolic-clear aria-label="Clear symbolic result">×</button></div><pre></pre>`
  box.querySelector('pre').textContent = state.symbolic.text
}

function symbolicText(raw) {
  let data = raw
  if (typeof raw === 'string') {
    const text = raw.trim()
    if (text.startsWith('{') || text.startsWith('[')) {
      try { data = JSON.parse(text) } catch { data = raw }
    } else return raw
  }
  if (data === null || data === undefined) return ''
  if (typeof data === 'string') return data
  if (typeof data === 'number' || typeof data === 'boolean') return String(data)
  if (typeof data === 'object') {
    for (const key of ['answer', 'result', 'response', 'symbolic', 'text', 'output', 'value']) {
      if (data[key] !== undefined && data[key] !== null) {
        const value = data[key]
        return typeof value === 'string' ? value : prettyBlock(value)
      }
    }
    const facts = data.facts ? (Array.isArray(data.facts) ? data.facts : [data.facts]) : []
    const measures = data.measures ? (Array.isArray(data.measures) ? data.measures : [data.measures]) : []
    if (facts.length || measures.length) {
      return [...facts, ...measures].map(item => typeof item === 'string' ? item : entryText(item)).join('\n')
    }
    return prettyBlock(data)
  }
  return String(data)
}

async function runSymbolicQuery(query) {
  const q = String(query || '').trim()
  if (!q) {
    state.symbolic = { query: '', text: '', kind: 'info' }
    renderSymbolicResult()
    return
  }
  const revision = ++state.symbolicRev
  state.symbolic = { query: q, text: 'Asking the engine…', kind: 'info' }
  renderSymbolicResult()
  if (state.symbolicUnsupported) {
    const local = (state.solve.facts || []).concat(localFacts(state.geom)).filter(line => line.toLowerCase().includes(q.toLowerCase()))
    state.symbolic = {
      query: q,
      text: 'This engine build does not expose a symbolic query command. Facts and o[]o receipts from solve are listed below.' +
        (local.length ? '\n\nMatching local facts:\n' + local.join('\n') : ''),
      kind: 'warn'
    }
    renderSymbolicResult()
    return
  }
  if (state.engineMissing || state.engineModule === null) {
    const local = localFacts(state.geom).filter(line => line.toLowerCase().includes(q.toLowerCase()))
    state.symbolic = {
      query: q,
      text: 'The geometry engine is not loaded. Local facts are shown below.' +
        (local.length ? '\n\nMatching local facts:\n' + local.join('\n') : ''),
      kind: 'warn'
    }
    renderSymbolicResult()
    return
  }
  const localMatches = () => (state.solve.facts || []).concat(localFacts(state.geom))
    .filter(line => String(line).toLowerCase().includes(q.toLowerCase()))
  try {
    const raw = await engineCall('symbolic', JSON.stringify({ query: q, scene: currentEngineScene() }))
    if (revision !== state.symbolicRev) return
    const data = parseEngineJson(raw)
    if (data && typeof data === 'object' && data.ok === false) {
      const issueText = Array.isArray(data.issues) ? data.issues.join(' ') : String(data.error || 'Unknown symbolic error')
      if (/unknown command/i.test(issueText)) {
        state.symbolicUnsupported = true
        const local = localMatches()
        state.symbolic = {
          query: q,
          text: 'This engine build does not expose a symbolic query command. Facts and o[]o receipts from solve are listed below.' +
            (local.length ? '\n\nMatching local facts:\n' + local.join('\n') : ''),
          kind: 'warn'
        }
      } else {
        state.symbolic = { query: q, text: 'Symbolic query issue: ' + issueText, kind: 'warn' }
      }
    } else {
      const text = symbolicText(raw)
      state.symbolic = { query: q, text: text || 'No answer returned.', kind: 'ok' }
    }
    renderSymbolicResult()
  } catch (err) {
    if (revision !== state.symbolicRev) return
    const message = err && err.message ? err.message : 'unknown error'
    const local = localMatches()
    state.symbolic = {
      query: q,
      text: `Symbolic query could not run: ${message}\n\nFacts and o[]o receipts from solve are still listed below.` +
        (local.length ? '\n\nMatching local facts:\n' + local.join('\n') : ''),
      kind: 'warn'
    }
    renderSymbolicResult()
  }
}

// ------------------------------------------------------------------ catalog: lessons & theorems

function currentLesson() {
  if (!state.project || !state.project.lessonId) return null
  return (state.catalog.lessons || []).find(lesson => lesson.id === state.project.lessonId) || null
}

function canonicalLessonId(id) {
  return LESSON_ALIASES[id] || id
}

function lessonSetup(lesson) {
  return lesson ? LESSON_SETUPS[canonicalLessonId(lesson.id)] || null : null
}

function lessonCheck(lesson) {
  if (!lesson) return null
  const fallback = LESSON_CHECKS[canonicalLessonId(lesson.id)] || null
  if (lesson.check && (lesson.check.type || lesson.check.description)) return lesson.check
  return fallback || lesson.check || null
}

function renderLessonList() {
  const list = $('lessonList')
  if (!list) return
  const lessons = state.catalog.lessons || []
  list.innerHTML = ''
  if (!lessons.length) {
    const p = document.createElement('p')
    p.className = 'emptyItem'
    p.textContent = state.catalogError ? 'No lessons loaded. Retry the catalog or keep constructing with local checks.' : 'No lessons in the catalog.'
    list.append(p)
    return
  }
  const activeId = state.project && state.project.lessonId
  for (const lesson of lessons) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'lessonItem' + (lesson.id === activeId ? ' active' : '')
    btn.dataset.lesson = lesson.id
    const meta = [lesson.level, lesson.steps.length ? `${lesson.steps.length} steps` : ''].filter(Boolean).join(' · ')
    btn.innerHTML = `<span class="lessonItemTop"><strong>${esc(lesson.title)}</strong>${lesson.level ? `<span class="levelTag">${esc(lesson.level)}</span>` : ''}</span><span class="lessonItemGoal">${esc(lesson.goal || '')}</span>${meta ? `<small>${esc(meta)}</small>` : ''}`
    list.append(btn)
  }
}

function renderLessonDetail() {
  const listView = $('lessonListView'), detail = $('lessonDetail')
  if (!listView || !detail) return
  const lesson = currentLesson()
  if (!lesson || state.lessonView === 'list') {
    listView.hidden = false
    detail.hidden = true
    detail.innerHTML = ''
    return
  }
  listView.hidden = true
  detail.hidden = false
  const hints = lesson.hints || []
  const shownHints = hints.slice(0, state.lessonHintIndex + 1)
  const setup = lessonSetup(lesson)
  const hasStart = !!(setup && setup.start) || !!lesson.starter
  const hasExample = !!(setup && setup.example)
  detail.innerHTML = `
    <button type="button" class="backLink" id="lessonBack">← All lessons</button>
    <div class="lessonDetailHead">
      ${lesson.level ? `<span class="levelTag">${esc(lesson.level)}</span>` : ''}
      <h2>${esc(lesson.title)}</h2>
      <p class="lessonGoal">${esc(lesson.goal || '')}</p>
      ${lesson.tools.length ? `<div class="tagRow">${lesson.tools.map(tool => `<span class="toolTag">${esc(tool)}</span>`).join('')}</div>` : ''}
    </div>
    <div class="lessonProgress">
      <div class="progressHead"><span>Progress</span><strong id="lessonProgressText">0%</strong></div>
      <progress id="lessonProgressBar" value="0" max="100" aria-label="Lesson progress"></progress>
    </div>
    <div id="lessonCheckBox" class="lessonCheck"></div>
    <section class="lessonSteps">
      <h3>Steps</h3>
      <ol id="lessonStepsList" class="stepList"></ol>
    </section>
    <section class="lessonHints">
      <div class="row"><h3>Hints</h3><button type="button" id="lessonHintBtn" ${hints.length && state.lessonHintIndex >= hints.length - 1 ? 'disabled' : ''}>${hints.length ? (state.lessonHintIndex >= hints.length - 1 ? 'All hints shown' : `Show hint ${Math.min(state.lessonHintIndex + 2, hints.length)} of ${hints.length}`) : 'No hints'}</button></div>
      <div id="lessonHintList" class="hintList">${shownHints.length ? shownHints.map(hint => `<p>${esc(hint)}</p>`).join('') : '<p class="finePrint">No hints for this lesson.</p>'}</div>
    </section>
    <div class="lessonActions">
      ${hasStart ? `<button type="button" id="lessonLoadStart">Load starter</button>` : ''}
      ${hasExample ? `<button type="button" class="primary" id="lessonLoadExample">Load worked example</button>` : ''}
      ${!hasStart && !hasExample ? `<button type="button" class="primary" id="lessonBlank">Start with a blank canvas</button>` : ''}
      <button type="button" id="lessonCheckBtn">Check progress</button>
    </div>
    ${!hasStart && !hasExample ? '<p class="finePrint">This lesson has no bundled starter; follow the steps on your current canvas or clear it first.</p>' : ''}`
  updateLessonProgress()
}

function lessonCorpus() {
  const extra = [...(state.solve.facts || []), ...(state.solve.measures || [])]
  return geometryCorpus(state.geom, extra)
}

function updateLessonProgress() {
  const lesson = currentLesson()
  const detail = $('lessonDetail')
  if (!lesson || !detail || detail.hidden) return
  const check = lessonCheck(lesson)
  const checkResult = evaluateLessonCheck(check, state.geom, state.project)
  const corpus = lessonCorpus()
  const stepDone = evaluateLessonSteps(lesson, corpus)
  const stepsList = $('lessonStepsList')
  if (stepsList) {
    stepsList.innerHTML = lesson.steps.map((step, index) => {
      const done = checkResult.ok || !!stepDone[index]
      return `<li class="stepItem${done ? ' done' : ''}"><span class="stepMark" aria-hidden="true">${done ? '✓' : '○'}</span><span>${esc(step)}</span></li>`
    }).join('') || '<li class="emptyItem">No steps listed.</li>'
  }
  const doneCount = lesson.steps.filter((step, index) => checkResult.ok || stepDone[index]).length
  const pct = checkResult.ok ? 100 : (lesson.steps.length ? Math.round((doneCount / lesson.steps.length) * 100) : 0)
  const bar = $('lessonProgressBar'), text = $('lessonProgressText')
  if (bar) bar.value = pct
  if (text) text.textContent = pct + '%'
  const box = $('lessonCheckBox')
  if (box) {
    box.className = 'lessonCheck ' + (checkResult.ok ? 'ok' : 'pending')
    box.innerHTML = `<strong>${checkResult.ok ? '✓ Goal check passed' : 'Goal check'}</strong>` +
      (check && check.description ? `<p>${esc(check.description)}</p>` : '') +
      `<p class="checkReason">${esc(checkResult.reason)}</p>`
  }
  const checkBtn = $('lessonCheckBtn')
  if (checkBtn) {
    // keep listener via delegation; update title
    checkBtn.title = checkResult.ok ? 'Goal check passes' : 'Re-run the lesson check'
  }
}

function loadLessonSetup(kind) {
  const lesson = currentLesson()
  if (!lesson) return
  const setup = lessonSetup(lesson)
  if (kind === 'blank') {
    if (state.draft) { cancelDraft(true); state.draft = null; canvas.setDraft([]) }
    state.project.scene = { points: [], segments: [], lines: [], circles: [], polygons: [] }
    state.project.deps = { points: {}, lines: {}, circles: {} }
    state.project.annotations = []
    state.selection = null
    commitChange()
    refreshModel()
    canvas.fit(state.geom)
    setStatus('Blank canvas ready for “' + lesson.title + '”. Undo restores your previous work.', 'info')
    return
  }
  const genericStarter = kind === 'start' && !(setup && setup.start) && lesson.starter ? lesson.starter : null
  const chosen = kind === 'start' ? (setup && setup.start) || genericStarter : setup && setup.example
  if (!chosen) return
  if (state.draft) { cancelDraft(true); state.draft = null; canvas.setDraft([]) }
  const source = JSON.parse(JSON.stringify(chosen))
  const rawScene = source.scene || {}
  if (genericStarter && Array.isArray(rawScene.points)) {
    for (const point of rawScene.points) delete point.fixed
  }
  state.project.scene = {
    points: Array.isArray(rawScene.points) ? rawScene.points : [],
    segments: Array.isArray(rawScene.segments) ? rawScene.segments : [],
    lines: Array.isArray(rawScene.lines) ? rawScene.lines : [],
    circles: Array.isArray(rawScene.circles) ? rawScene.circles : [],
    polygons: Array.isArray(rawScene.polygons) ? rawScene.polygons : []
  }
  state.project.deps = normalizeDeps(source.deps)
  state.project.annotations = normalizeAnnotations(source.annotations)
  pruneModel(state.project)
  state.selection = null
  commitChange()
  refreshModel()
  canvas.fit(state.geom)
  setStatus(kind === 'example' ? `Loaded a worked example for “${lesson.title}”. Drag free points to explore it.` : `Loaded the starter construction for “${lesson.title}”.`, 'ok')
  scheduleSolve(0)
}

function renderTheorems() {
  const list = $('theoremList')
  if (!list) return
  const query = state.theoremQuery.trim().toLowerCase()
  const theorems = (state.catalog.theorems || []).filter(theorem => {
    if (!query) return true
    return [theorem.name, theorem.description, theorem.statement, theorem.formula, theorem.orbit, theorem.why, theorem.check, theorem.category,
      ...(theorem.proof || []), ...(theorem.conditions || []), ...(theorem.conclusion || [])]
      .join(' ').toLowerCase().includes(query)
  })
  list.innerHTML = ''
  if (!theorems.length) {
    const p = document.createElement('p')
    p.className = 'emptyItem'
    p.textContent = state.catalogError ? 'No theorem references loaded.' : (query ? 'No theorems match that search.' : 'No theorems in the catalog.')
    list.append(p)
    return
  }
  for (const theorem of theorems) {
    const article = document.createElement('article')
    article.className = 'theoremCard'
    article.dataset.theorem = theorem.id
    const tags = [theorem.category, theorem.level].filter(Boolean)
    article.innerHTML = `
      <button type="button" class="theoremHead" aria-expanded="false">
        <span><strong>${esc(theorem.name)}</strong>${tags.length ? `<small>${esc(tags.join(' · '))}</small>` : ''}</span>
        <span class="chevron" aria-hidden="true">▾</span>
      </button>
      <div class="theoremBody" hidden>
        ${theorem.description ? `<p>${esc(theorem.description)}</p>` : ''}
        ${theorem.statement && theorem.statement !== theorem.description ? `<p>${esc(theorem.statement)}</p>` : ''}
        ${theorem.formula ? `<p class="formula"><code>${esc(theorem.formula)}</code></p>` : ''}
        ${theorem.orbit ? `<p class="formula orbitFormula"><code>${esc(theorem.orbit)}</code></p>` : ''}
        ${theorem.conditions.length ? `<h4>When it applies</h4><ul>${theorem.conditions.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
        ${theorem.conclusion.length ? `<h4>What follows</h4><ul>${theorem.conclusion.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
        ${theorem.proof.length ? `<h4>Proof sketch</h4><ul>${theorem.proof.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
        ${theorem.why ? `<h4>Why it works</h4><p>${esc(theorem.why)}</p>` : ''}
        ${theorem.check ? `<h4>How to check</h4><p>${esc(theorem.check)}</p>` : ''}
        ${theorem.lessons.length ? `<div class="relatedLessons"><span class="finePrint">Related lessons</span>${theorem.lessons.map(id => `<button type="button" class="linkBtn" data-open-lesson="${esc(id)}">${esc(lessonTitle(id))}</button>`).join('')}</div>` : ''}
      </div>`
    list.append(article)
  }
}

function lessonTitle(id) {
  const lesson = (state.catalog.lessons || []).find(item => item.id === id)
  return lesson ? lesson.title : id
}

function openLesson(id) {
  if (!state.project) return
  const lesson = (state.catalog.lessons || []).find(item => item.id === id)
  if (!lesson) return
  state.project.lessonId = lesson.id
  state.lessonHintIndex = 0
  state.lessonView = 'detail'
  renderLessonList()
  switchLeftTab('lessons')
  renderLessonDetail()
  touch()
  const empty = !state.project.scene.points.length && !state.project.scene.segments.length && !state.project.scene.lines.length && !state.project.scene.circles.length && !state.project.scene.polygons.length
  const setup = lessonSetup(lesson)
  if (empty && ((setup && setup.start) || lesson.starter)) loadLessonSetup('start')
  setStatus(`Lesson selected: ${lesson.title}`, 'info')
}

function switchLeftTab(tab) {
  const lessons = tab !== 'theorems'
  $('tabLessons').classList.toggle('active', lessons)
  $('tabLessons').setAttribute('aria-selected', String(lessons))
  $('tabTheorems').classList.toggle('active', !lessons)
  $('tabTheorems').setAttribute('aria-selected', String(!lessons))
  $('lessonsPane').hidden = !lessons
  $('theoremsPane').hidden = lessons
  if (lessons && state.project && state.project.lessonId) renderLessonDetail()
}

// ------------------------------------------------------------------ tools & interactions

function setTool(tool) {
  if (!TOOL_BY_ID[tool]) tool = 'select'
  if (state.draft) {
    const restored = cancelDraft(true)
    if (restored) refreshModel()
  }
  state.tool = tool
  if (canvas) { canvas.setTool(tool); canvas.setDraft([]) }
  document.querySelectorAll('#toolButtons .tool').forEach(btn => {
    const active = btn.dataset.tool === tool
    btn.classList.toggle('active', active)
    btn.setAttribute('aria-pressed', String(active))
  })
  setToolHint(TOOL_HINTS[tool] || '')
  updateTransformBar()
  updateHistoryButtons()
}

function updateTransformBar() {
  const bar = $('transformBar')
  if (!bar) return
  if (!['reflect', 'rotate', 'translate'].includes(state.tool)) {
    bar.hidden = true
    bar.innerHTML = ''
    return
  }
  const tool = state.tool
  const opts = state.transformOpts
  const sel = state.selection
  const target = sel ? `${KIND_LABELS[sel.kind] || sel.kind} ${sel.id}` : 'No selection — click a point or shape on the canvas'
  let fields = ''
  if (tool === 'reflect') {
    const options = ['<option value="x">x-axis</option>', '<option value="y">y-axis</option>']
    if (state.geom) {
      for (const l of state.geom.lines) options.push(`<option value="line:${esc(l.id)}">line ${esc(l.id)}</option>`)
      for (const s of state.geom.segments) options.push(`<option value="line:${esc(s.id)}">segment ${esc(s.id)}</option>`)
    }
    const selected = options.some(opt => opt.includes(`value="${esc(opts.axis)}"`)) ? opts.axis : 'x'
    opts.axis = selected
    fields = `<label>Mirror line <select id="transformAxis">${options.join('').replace(`value="${esc(selected)}"`, `value="${esc(selected)}" selected`)}</select></label>`
  } else if (tool === 'rotate') {
    const options = ['<option value="origin">origin (0, 0)</option>']
    if (state.geom) for (const p of state.geom.points) options.push(`<option value="${esc(p.id)}">point ${esc(p.id)}</option>`)
    const selected = options.some(opt => opt.includes(`value="${esc(opts.center)}"`)) ? opts.center : 'origin'
    opts.center = selected
    fields = `<label>Center <select id="transformCenter">${options.join('').replace(`value="${esc(selected)}"`, `value="${esc(selected)}" selected`)}</select></label>
      <label>Angle <span class="unitInput"><input id="transformAngle" type="number" step="any" value="${esc(opts.angle)}" aria-label="Rotation angle in degrees"><span>°</span></span></label>`
  } else {
    fields = `<label>dx <input id="transformDx" type="number" step="any" value="${esc(opts.dx)}"></label>
      <label>dy <input id="transformDy" type="number" step="any" value="${esc(opts.dy)}"></label>`
  }
  bar.hidden = false
  bar.innerHTML = `
    <span class="transformTitle">${esc(cap(tool))}</span>
    <span class="transformTarget">${esc(target)}</span>
    ${fields}
    <button type="button" id="applyTransform" class="primary" ${sel ? '' : 'disabled'}>Apply</button>
    <button type="button" id="cancelTransform">Cancel</button>`
  const bindInput = (id, key) => {
    const input = $(id)
    if (!input) return
    input.addEventListener('input', () => { opts[key] = input.value })
    input.addEventListener('change', () => { opts[key] = input.value })
    input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); applyTransform() } })
  }
  if (tool === 'reflect') bindInput('transformAxis', 'axis')
  else if (tool === 'rotate') { bindInput('transformCenter', 'center'); bindInput('transformAngle', 'angle') }
  else { bindInput('transformDx', 'dx'); bindInput('transformDy', 'dy') }
  const applyBtn = $('applyTransform'), cancelBtn = $('cancelTransform')
  if (applyBtn) applyBtn.addEventListener('click', applyTransform)
  if (cancelBtn) cancelBtn.addEventListener('click', () => setTool('select'))
}

function readTransformSpec() {
  const opts = state.transformOpts
  if (state.tool === 'reflect') {
    const axis = opts.axis || 'x'
    if (axis.startsWith('line:')) return { type: 'reflect', axis: { kind: 'line', id: axis.slice(5) } }
    if (axis === 'x' || axis === 'y') return { type: 'reflect', axis: { kind: axis } }
    throw Error('Choose a mirror line.')
  }
  if (state.tool === 'rotate') {
    const angle = Number(opts.angle)
    if (!Number.isFinite(angle)) throw Error('Enter a numeric rotation angle.')
    return { type: 'rotate', center: opts.center && opts.center !== 'origin' ? opts.center : null, angle }
  }
  if (state.tool === 'translate') {
    const dx = Number(opts.dx), dy = Number(opts.dy)
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw Error('Enter numeric dx and dy values.')
    return { type: 'translate', dx, dy }
  }
  throw Error('Choose a transform tool first.')
}

function applyTransform() {
  if (!state.selection) { setStatus('Select a point or shape first: click one on the canvas, then Apply.', 'error'); return }
  const sel = state.selection
  let spec
  try { spec = readTransformSpec() } catch (err) { setStatus(err.message, 'error'); return }
  const project = state.project
  const geom = state.geom
  const before = cloneModel(project)
  const makePoint = srcId => {
    if (!geom.pointMap.has(srcId)) throw Error(`Point ${srcId} is missing.`)
    const newId = preferredPointId(project, srcId)
    const base = JSON.parse(JSON.stringify(spec))
    project.deps.points[newId] = { ...base, src: srcId }
    return newId
  }
  let newSelection = null
  try {
    if (sel.kind === 'point') {
      newSelection = { kind: 'point', id: makePoint(sel.id) }
    } else if (sel.kind === 'segment') {
      const def = (project.scene.segments || []).find(s => s.id === sel.id)
      if (!def) throw Error('That segment no longer exists.')
      const a = makePoint(def.a), b = makePoint(def.b)
      const id = nextObjectId(project, 's')
      project.scene.segments.push({ id, a, b })
      newSelection = { kind: 'segment', id }
    } else if (sel.kind === 'line') {
      const regular = (project.scene.lines || []).find(l => l.id === sel.id)
      if (regular) {
        const a = makePoint(regular.a), b = makePoint(regular.b)
        const id = nextObjectId(project, 'l')
        project.scene.lines.push({ id, a, b })
        newSelection = { kind: 'line', id }
      } else {
        const resolved = geom.lineMap.get(sel.id)
        if (!resolved) throw Error('That line no longer exists.')
        const ta = transformXY(resolved.a, spec, geom), tb = transformXY(resolved.b, spec, geom)
        if (!ta || !tb) throw Error('Could not transform this line with the current options.')
        const a = nextPointId(project); project.scene.points.push({ id: a, x: ta.x, y: ta.y })
        const b = nextPointId(project); project.scene.points.push({ id: b, x: tb.x, y: tb.y })
        const id = nextObjectId(project, 'l')
        project.scene.lines.push({ id, a, b })
        newSelection = { kind: 'line', id }
      }
    } else if (sel.kind === 'circle') {
      const def = (project.scene.circles || []).find(c => c.id === sel.id)
      const resolved = geom.circleMap.get(sel.id)
      if (!def || !resolved) throw Error('That circle no longer exists.')
      const center = makePoint(def.center)
      const id = nextObjectId(project, 'c')
      project.scene.circles.push({ id, center, r: clean(resolved.r) })
      newSelection = { kind: 'circle', id }
    } else if (sel.kind === 'polygon') {
      const def = (project.scene.polygons || []).find(g => g.id === sel.id)
      if (!def) throw Error('That polygon no longer exists.')
      const points = def.points.map(id => makePoint(id))
      const id = nextObjectId(project, 'g')
      project.scene.polygons.push({ id, points })
      newSelection = { kind: 'polygon', id }
    } else {
      throw Error('Select a point, segment, line, circle or polygon to transform.')
    }
  } catch (err) {
    applySnapshot(project, before)
    refreshModel()
    setStatus(err && err.message ? err.message : 'Could not apply the transform.', 'error')
    return
  }
  commitChange()
  state.selection = newSelection
  setTool('select')
  refreshModel()
  scheduleSolve(0)
  setStatus(`${cap(spec.type)} applied: ${sel.kind} ${sel.id} → ${newSelection.kind} ${newSelection.id}.`, 'ok')
}

function ensureDraft(type, extra = {}) {
  if (!state.draft || state.draft.type !== type) {
    state.draft = { type, historyIndexBefore: state.historyIndex, changed: false, ...extra }
  }
  updateHistoryButtons()
  return state.draft
}

function finishDraft() {
  state.draft = null
  if (canvas) canvas.setDraft([])
  updateHistoryButtons()
}

function commitOp(op) {
  commitChange({ coalesce: op.historyIndexBefore != null && state.historyIndex > op.historyIndexBefore })
}

function cancelDraft(restore = true) {
  const draft = state.draft
  if (!draft) return false
  let restored = false
  if (restore && draft.historyIndexBefore != null && state.historyIndex > draft.historyIndexBefore && state.history[draft.historyIndexBefore] != null) {
    state.historyIndex = draft.historyIndexBefore
    state.history.length = state.historyIndex + 1
    applySnapshot(state.project, state.history[state.historyIndex])
    restored = true
  }
  state.draft = null
  if (canvas) canvas.setDraft([])
  updateHistoryButtons()
  return restored
}

function addFreePoint(world) {
  const id = nextPointId(state.project)
  state.project.scene.points.push({ id, x: clean(world.x), y: clean(world.y) })
  return id
}

function snapPointFor(world) {
  return { x: clean(world.x), y: clean(world.y) }
}

function pickPoint(world, hit, op) {
  if (hit && hit.kind === 'point' && state.geom.pointMap.has(hit.id)) return { id: hit.id, created: false }
  const id = addFreePoint(world)
  if (op) op.changed = true
  return { id, created: true }
}

function handleCanvasClick(world, hit) {
  if (!state.project) return
  const tool = state.tool

  if (tool === 'select') {
    setSelection(hit ? { kind: hit.kind, id: hit.id } : null)
    return
  }

  if (tool === 'delete') {
    if (!hit) { setStatus('Click an object to delete it.', 'info'); return }
    const { kind, id } = hit
    deleteFromModel(state.project, kind, id)
    commitChange()
    if (state.selection && state.selection.kind === kind && state.selection.id === id) state.selection = null
    refreshModel()
    scheduleSolve(0)
    setStatus(`Deleted ${kind} ${id}.`, 'ok')
    return
  }

  if (tool === 'point') {
    if (hit && hit.kind === 'point') {
      setSelection({ kind: 'point', id: hit.id })
      setStatus(`Selected point ${hit.id}.`, 'info')
      return
    }
    const id = addFreePoint(world)
    commitChange()
    state.selection = { kind: 'point', id }
    refreshModel()
    setStatus(`Point ${id} placed at (${fmt(world.x)}, ${fmt(world.y)}).`, 'ok')
    return
  }

  if (['reflect', 'rotate', 'translate'].includes(tool)) {
    setSelection(hit ? { kind: hit.kind, id: hit.id } : null)
    if (hit) setStatus(`Selected ${hit.kind} ${hit.id}. Choose transform options and Apply.`, 'info')
    return
  }

  const p = snapPointFor(world)
  if (tool === 'segment' || tool === 'line') {
    const op = ensureDraft(tool, { a: null })
    const pick = pickPoint(p, hit, op)
    if (!op.a) {
      op.a = pick.id
      if (op.changed) { commitOp(op); op.changed = false; refreshModel() }
      setToolHint(`${cap(tool)}: click the second point (Esc cancels).`)
      return
    }
    if (pick.id === op.a) {
      setStatus('Choose a different point for the second endpoint.', 'error')
      return
    }
    const id = nextObjectId(state.project, tool === 'segment' ? 's' : 'l')
    if (tool === 'segment') state.project.scene.segments.push({ id, a: op.a, b: pick.id })
    else state.project.scene.lines.push({ id, a: op.a, b: pick.id })
    op.changed = true
    commitOp(op)
    state.selection = { kind: tool, id }
    finishDraft()
    refreshModel()
    setToolHint(TOOL_HINTS[tool])
    setStatus(`${cap(tool)} ${id} created.`, 'ok')
    return
  }

  if (tool === 'circle') {
    const op = ensureDraft('circle', { center: null })
    const pick = pickPoint(p, hit, op)
    if (!op.center) {
      op.center = pick.id
      if (op.changed) { commitOp(op); op.changed = false; refreshModel() }
      setToolHint('Circle: click a point on the circle to set the radius (Esc cancels).')
      return
    }
    if (pick.id === op.center) {
      setStatus('Choose a different point for the radius.', 'error')
      return
    }
    const center = state.geom.pointMap.get(op.center)
    const through = state.geom.pointMap.get(pick.id) || p
    if (!center) { setStatus('The circle center is missing.', 'error'); return }
    const r = Math.hypot(through.x - center.x, through.y - center.y)
    if (!(r > 1e-9)) { setStatus('The radius must be greater than zero.', 'error'); return }
    const id = nextObjectId(state.project, 'c')
    state.project.scene.circles.push({ id, center: op.center, r: clean(r) })
    state.project.deps.circles[id] = { type: 'circle', center: op.center, through: pick.id }
    op.changed = true
    commitOp(op)
    state.selection = { kind: 'circle', id }
    finishDraft()
    refreshModel()
    setToolHint(TOOL_HINTS.circle)
    setStatus(`Circle ${id} created with center ${op.center} and radius ${fmt(r)}.`, 'ok')
    return
  }

  if (tool === 'polygon') {
    const op = ensureDraft('polygon', { points: [] })
    if (hit && hit.kind === 'point' && op.points.length && hit.id === op.points[0]) {
      if (op.points.length >= 3) { closePolygon(op); return }
      setStatus('A polygon needs at least three points.', 'error')
      return
    }
    if (hit && hit.kind === 'point' && op.points.includes(hit.id)) {
      setStatus('That point is already part of this polygon.', 'error')
      return
    }
    const pick = pickPoint(p, hit, op)
    op.points.push(pick.id)
    if (op.changed) { commitOp(op); op.changed = false; refreshModel() }
    setToolHint(`Polygon: ${op.points.length} point${op.points.length === 1 ? '' : 's'}. Click the first point, press Enter, or double-click to close.`)
    return
  }

  if (tool === 'midpoint') {
    const op = ensureDraft('midpoint', { a: null })
    const pick = pickPoint(p, hit, op)
    if (!op.a) {
      op.a = pick.id
      if (op.changed) { commitOp(op); op.changed = false; refreshModel() }
      setToolHint('Midpoint: click the second point (Esc cancels).')
      return
    }
    if (pick.id === op.a) { setStatus('Choose two different points for the midpoint.', 'error'); return }
    const id = nextPointId(state.project)
    state.project.deps.points[id] = { type: 'midpoint', a: op.a, b: pick.id }
    commitOp(op)
    state.selection = { kind: 'point', id }
    finishDraft()
    refreshModel()
    setToolHint(TOOL_HINTS.midpoint)
    setStatus(`Midpoint ${id} constructed between ${op.a} and ${pick.id}.`, 'ok')
    return
  }

  if (tool === 'angle') {
    const op = ensureDraft('angle', { points: [] })
    if (hit && hit.kind === 'point' && op.points.includes(hit.id)) {
      setStatus('Choose a distinct point for each part of the angle.', 'error')
      return
    }
    const pick = pickPoint(p, hit, op)
    op.points.push(pick.id)
    if (op.changed) { commitOp(op); op.changed = false; refreshModel() }
    if (op.points.length === 1) setToolHint('Angle: click the vertex of the angle (second point).')
    else if (op.points.length === 2) setToolHint('Angle: click a point on the second ray (third point).')
    else {
      const [a, b, c] = op.points
      const id = nextObjectId(state.project, 'a')
      state.project.annotations.push({ id, type: 'angle', a, b, c })
      commitOp(op)
      state.selection = { kind: 'annotation', id }
      finishDraft()
      refreshModel()
      setToolHint(TOOL_HINTS.angle)
      const ann = state.geom.annotationMap.get(id)
      const deg = ann ? measureAngleDeg(ann.a, ann.b, ann.c) : null
      setStatus(`Angle ${id} = ${deg == null ? '—' : fmt(deg, 2) + '°'}.`, 'ok')
    }
    return
  }

  if (tool === 'intersection') {
    const op = ensureDraft('intersection', { first: null })
    if (!hit || !['segment', 'line', 'circle'].includes(hit.kind)) {
      setStatus('Intersection: click a segment, line or circle.', 'info')
      return
    }
    if (!op.first) {
      op.first = { kind: hit.kind, id: hit.id }
      setSelection({ kind: hit.kind, id: hit.id })
      setToolHint('Intersection: now click a second segment, line or circle (Esc cancels).')
      setStatus(`First object: ${hit.kind} ${hit.id}.`, 'info')
      return
    }
    if (hit.kind === op.first.kind && hit.id === op.first.id) {
      setStatus('Pick a different object as the second intersection object.', 'error')
      return
    }
    const getObject = sel => sel.kind === 'segment' ? state.geom.segmentMap.get(sel.id)
      : sel.kind === 'line' ? state.geom.lineMap.get(sel.id)
      : sel.kind === 'circle' ? state.geom.circleMap.get(sel.id) : null
    const firstObj = getObject(op.first), secondObj = getObject({ kind: hit.kind, id: hit.id })
    if (!firstObj || !secondObj) { setStatus('Those objects could not be resolved.', 'error'); return }
    const hits = intersectObjects(firstObj, secondObj)
    if (!hits.length) {
      setStatus(`No intersection between ${op.first.id} and ${hit.id} in the current position.`, 'error')
      return
    }
    const created = []
    for (let i = 0; i < hits.length; i++) {
      const id = nextPointId(state.project)
      state.project.deps.points[id] = { type: 'intersection', of: [op.first.id, hit.id], branch: i }
      created.push(id)
    }
    commitOp(op)
    state.selection = { kind: 'point', id: created[created.length - 1] }
    finishDraft()
    refreshModel()
    setToolHint(TOOL_HINTS.intersection)
    setStatus(created.length === 1 ? `Intersection point ${created[0]} created.` : `${created.length} intersection points created: ${created.join(', ')}.`, 'ok')
    return
  }

  if (tool === 'perpendicular' || tool === 'parallel') {
    const op = ensureDraft(tool, { ref: null })
    if (!op.ref) {
      if (!hit || !['line', 'segment'].includes(hit.kind)) {
        setStatus(`${cap(tool)}: first click a line or segment.`, 'info')
        return
      }
      op.ref = { kind: hit.kind, id: hit.id }
      setSelection({ kind: hit.kind, id: hit.id })
      setToolHint(`${cap(tool)}: now click the point it should pass through (Esc cancels).`)
      setStatus(`Reference: ${hit.kind} ${hit.id}.`, 'info')
      return
    }
    const pick = pickPoint(p, hit, op)
    if (op.ref.id === pick.id) { setStatus('Choose a point to carry the new line.', 'error'); return }
    const id = nextObjectId(state.project, 'l')
    state.project.deps.lines[id] = { type: tool === 'perpendicular' ? 'perpendicular' : 'parallel', ref: op.ref.id, through: pick.id }
    commitOp(op)
    state.selection = { kind: 'line', id }
    finishDraft()
    refreshModel()
    setToolHint(TOOL_HINTS[tool])
    setStatus(`${cap(tool)} line ${id} created through ${pick.id}.`, 'ok')
    return
  }
}

function closePolygon(op) {
  if (!op || op.points.length < 3) {
    setStatus('A polygon needs at least three points.', 'error')
    return false
  }
  const id = nextObjectId(state.project, 'g')
  state.project.scene.polygons.push({ id, points: op.points.slice() })
  commitOp(op)
  state.selection = { kind: 'polygon', id }
  finishDraft()
  refreshModel()
  setToolHint(TOOL_HINTS[state.tool])
  setStatus(`Polygon ${id} created with ${op.points.length} vertices.`, 'ok')
  return true
}

function handleDoubleClick() {
  if (state.tool === 'polygon' && state.draft && state.draft.type === 'polygon') {
    if (state.draft.points.length >= 3) closePolygon(state.draft)
  }
}

function handlePointerMove(world, hit, snap) {
  if (!state.draft) return
  if (!world) return
  const d = state.draft
  const getP = id => state.geom && state.geom.pointMap.get(id)
  const draft = []
  if (d.type === 'segment' || d.type === 'line') {
    if (d.a && getP(d.a)) draft.push({ kind: d.type, a: getP(d.a), b: world })
  } else if (d.type === 'circle') {
    const c = d.center && getP(d.center)
    if (c) {
      const r = Math.hypot(world.x - c.x, world.y - c.y)
      if (r > 1e-6) draft.push({ kind: 'circle', center: c, r })
    }
  } else if (d.type === 'polygon') {
    const pts = d.points.map(getP).filter(Boolean)
    if (pts.length) draft.push({ kind: 'polygon', points: [...pts, world], closed: false })
  } else if (d.type === 'midpoint') {
    const a = d.a && getP(d.a)
    if (a) {
      draft.push({ kind: 'segment', a, b: world })
      draft.push({ kind: 'point', x: (a.x + world.x) / 2, y: (a.y + world.y) / 2 })
    }
  } else if (d.type === 'angle') {
    const pts = d.points.map(getP).filter(Boolean)
    if (pts.length === 1) draft.push({ kind: 'segment', a: pts[0], b: world })
    else if (pts.length === 2) {
      draft.push({ kind: 'segment', a: pts[0], b: pts[1] })
      draft.push({ kind: 'segment', a: pts[1], b: world })
      if (measureAngleDeg(pts[0], pts[1], world) != null) draft.push({ kind: 'angle', a: pts[0], b: pts[1], c: world })
    }
  } else if (d.type === 'perpendicular' || d.type === 'parallel') {
    if (d.ref) {
      const ref = state.geom.segmentMap.get(d.ref.id) || state.geom.lineMap.get(d.ref.id)
      if (ref) {
        const dx0 = ref.b.x - ref.a.x, dy0 = ref.b.y - ref.a.y
        const len = Math.hypot(dx0, dy0)
        if (len > 1e-9) {
          let dx = dx0 / len, dy = dy0 / len
          if (d.type === 'perpendicular') { const t = dx; dx = -dy; dy = t }
          const half = 6
          draft.push({ kind: 'line', a: { x: world.x - dx * half, y: world.y - dy * half }, b: { x: world.x + dx * half, y: world.y + dy * half } })
        }
      }
    }
  }
  if (canvas) canvas.setDraft(draft)
  void hit
  void snap
}

function handlePointDragStart(id) {
  if (!state.project) return
  state.drag = { id, moved: false }
  state.selection = { kind: 'point', id }
  if (canvas) canvas.setSelection(state.selection)
  renderSelection()
}

function handlePointDrag(id, pos) {
  const point = (state.project.scene.points || []).find(p => p.id === id)
  if (!point) return
  if (!state.drag) state.drag = { id, moved: false }
  if (point.x === pos.x && point.y === pos.y) return
  point.x = clean(pos.x)
  point.y = clean(pos.y)
  commitChange({ coalesce: state.drag.moved })
  state.drag.moved = true
  refreshModel({ solve: true, save: true, light: true })
}

function handlePointDragEnd(id) {
  const moved = state.drag && state.drag.moved
  state.drag = null
  if (!moved) return
  refreshModel()
  scheduleSolve(20)
  const p = state.geom.pointMap.get(id)
  if (p) setStatus(`Moved point ${id} to (${fmt(p.x)}, ${fmt(p.y)}).`, 'ok')
}

function handlePointDragCancel() {
  state.drag = null
}

function deleteSelection() {
  if (!state.selection) return
  if (state.draft) { cancelDraft(true); if (state.geom) refreshModel(); return }
  const { kind, id } = state.selection
  deleteFromModel(state.project, kind, id)
  commitChange()
  state.selection = null
  refreshModel()
  scheduleSolve(0)
  setStatus(`Deleted ${kind} ${id}.`, 'ok')
}

function undo() {
  if (!state.project) return
  if (state.draft) {
    const before = state.draft.historyIndexBefore
    if (before != null && state.historyIndex > before) {
      cancelDraft(true)
      refreshModel()
      scheduleSolve(0)
      setStatus('Undid the in-progress construction.', 'info')
      return
    }
    state.draft = null
    if (canvas) canvas.setDraft([])
    setToolHint(TOOL_HINTS[state.tool])
    updateHistoryButtons()
  }
  if (state.historyIndex <= 0) { setStatus('Nothing to undo.', 'info'); return }
  state.historyIndex--
  applySnapshot(state.project, state.history[state.historyIndex])
  state.selection = null
  refreshModel()
  scheduleSolve(0)
  setStatus('Undid the last change.', 'info')
}

function redo() {
  if (!state.project) return
  if (state.draft) {
    cancelDraft(true)
    refreshModel()
    return
  }
  if (state.historyIndex >= state.history.length - 1) { setStatus('Nothing to redo.', 'info'); return }
  state.historyIndex++
  applySnapshot(state.project, state.history[state.historyIndex])
  state.selection = null
  refreshModel()
  scheduleSolve(0)
  setStatus('Redid the change.', 'info')
}

function clearCanvas() {
  if (!state.project) return
  if (state.draft) {
    cancelDraft(true)
    state.draft = null
    if (canvas) canvas.setDraft([])
  }
  const project = state.project
  const empty = !project.scene.points.length && !project.scene.segments.length && !project.scene.lines.length && !project.scene.circles.length && !project.scene.polygons.length && !project.annotations.length && !Object.keys(project.deps.points).length && !Object.keys(project.deps.lines).length && !Object.keys(project.deps.circles).length
  if (empty) { setStatus('The canvas is already empty.', 'info'); return }
  project.scene = { points: [], segments: [], lines: [], circles: [], polygons: [] }
  project.deps = { points: {}, lines: {}, circles: {} }
  project.annotations = []
  state.selection = null
  commitChange()
  refreshModel()
  scheduleSolve(0)
  setStatus('Canvas cleared. Undo restores it.', 'info')
}

// ------------------------------------------------------------------ projects, theme, panels, files

function activeProject() {
  return state.workspace.projects.find(p => p.id === state.workspace.activeId) || state.workspace.projects[0]
}

function renderProjectSelect() {
  const select = $('projects')
  select.innerHTML = ''
  for (const project of state.workspace.projects) {
    const option = document.createElement('option')
    option.value = project.id
    option.textContent = project.name || 'Untitled construction'
    select.append(option)
  }
  select.value = state.workspace.activeId
  document.title = `${state.project ? state.project.name : 'Geometry Lab'} · Geometry Lab`
}

function loadProjectIntoUI(project) {
  state.project = project
  state.workspace.activeId = project.id
  state.selection = null
  state.draft = null
  state.drag = null
  state.solve = emptySolve()
  state.solveRev++
  state.lessonHintIndex = 0
  state.agent = {
    transcript: (project.agentTranscript || []).slice(),
    answer: '',
    pending: null,
    pendingText: '',
    preview: null,
    previewText: '',
    planText: '',
    auditRaw: null,
    busy: false,
    session: project.agentSession || null,
    workspace: project.agentWorkspace || null
  }
  if (canvas) { canvas.setDerived([]); canvas.setDraft([]); canvas.setSelection(null); canvas.setTool(state.tool) }
  resetHistory()
  state.geom = computeGeometry(project)
  if (canvas) {
    canvas.setGeom(state.geom)
    if (project.view) canvas.setView(project.view)
    else canvas.fit(state.geom)
  }
  state.lessonView = project.lessonId ? 'detail' : 'list'
  renderProjectSelect()
  renderSelection()
  renderOrbitFacts()
  renderOrbitMeasures()
  renderOrbitIssues()
  renderSymbolicResult()
  renderLessonList()
  renderLessonDetail()
  renderOrbitIdentities()
  renderAgent()
  applyTheme()
  updateEngineBadge()
  updateHistoryButtons()
  updateTransformBar()
  scheduleSolve(0)
}

function switchProject(id) {
  if (!state.workspace || !state.workspace.projects.some(p => p.id === id)) return
  if (state.project && state.project.id === id) return
  if (state.draft) {
    cancelDraft(true)
    state.draft = null
  }
  state.workspace.activeId = id
  saveNow()
  const project = activeProject()
  loadProjectIntoUI(project)
  setStatus(`Opened ${project.name}.`, 'info')
}

function uniqueProjectName(base) {
  const names = new Set(state.workspace.projects.map(p => p.name))
  if (!names.has(base)) return base
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base} ${i}`
    if (!names.has(candidate)) return candidate
  }
  return `${base} ${Date.now()}`
}

function newProject() {
  if (state.draft) { cancelDraft(true); state.draft = null }
  const project = createProject(uniqueProjectName('Untitled construction'))
  state.workspace.projects.push(project)
  state.workspace.activeId = project.id
  loadProjectIntoUI(project)
  saveNow()
  setStatus('New blank construction created.', 'ok')
}

function renameProject(name) {
  const trimmed = String(name || '').trim()
  if (!trimmed) { setStatus('Enter a project name.', 'error'); return }
  state.project.name = trimmed.slice(0, 80)
  renderProjectSelect()
  renderProjectsDialog()
  touch()
  setStatus(`Project renamed to “${state.project.name}”.`, 'ok')
}

function deleteProject(id) {
  if (state.workspace.projects.length <= 1) {
    setStatus('Keep at least one project in the workspace.', 'error')
    return
  }
  const project = state.workspace.projects.find(p => p.id === id)
  if (!project) return
  if (typeof confirm === 'function' && !confirm(`Delete project “${project.name}”? This cannot be undone.`)) return
  const wasActive = state.workspace.activeId === id
  state.workspace.projects = state.workspace.projects.filter(p => p.id !== id)
  if (wasActive) {
    const next = state.workspace.projects[0]
    state.workspace.activeId = next.id
    loadProjectIntoUI(next)
  }
  renderProjectSelect()
  renderProjectsDialog()
  saveNow()
  setStatus(`Deleted project “${project.name}”.`, 'info')
}

function renderProjectsDialog() {
  const list = $('projectList')
  if (!list) return
  list.innerHTML = ''
  for (const project of state.workspace.projects) {
    const row = document.createElement('div')
    row.className = 'projectRow' + (project.id === state.workspace.activeId ? ' active' : '')
    const info = document.createElement('div')
    info.className = 'projectInfo'
    const updated = new Date(project.updated || Date.now()).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    info.innerHTML = `<strong>${esc(project.name)}</strong><small>${esc(updated)} · ${project.scene.points.length} points · ${project.scene.polygons.length + project.scene.segments.length + project.scene.lines.length + project.scene.circles.length} shapes</small>`
    row.append(info)
    if (project.id === state.workspace.activeId) {
      const badge = document.createElement('span')
      badge.className = 'pill'
      badge.textContent = 'Active'
      row.append(badge)
    } else {
      const openBtn = document.createElement('button')
      openBtn.type = 'button'
      openBtn.textContent = 'Open'
      openBtn.addEventListener('click', () => { switchProject(project.id); $('projectsDialog').close() })
      row.append(openBtn)
    }
    const delBtn = document.createElement('button')
    delBtn.type = 'button'
    delBtn.textContent = 'Delete'
    delBtn.className = 'dangerBtn'
    delBtn.disabled = state.workspace.projects.length <= 1
    delBtn.addEventListener('click', () => deleteProject(project.id))
    row.append(delBtn)
    list.append(row)
  }
  const input = $('projectRenameInput')
  if (input && document.activeElement !== input) input.value = state.project.name
}

function exportProject() {
  if (!state.project) return
  try {
    const text = exportGeomCedr(state.project)
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const base = (state.project.name || 'geometry').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'geometry'
    link.href = url
    link.download = `${base}.geom.cedr`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setStatus(`Exported ${base}.geom.cedr`, 'ok')
  } catch (err) {
    setStatus('Export failed: ' + (err && err.message ? err.message : 'unknown error'), 'error')
  }
}

async function importFile(file) {
  if (!file) return
  try {
    const text = await file.text()
    const data = importGeomCedr(text)
    if (state.draft) { cancelDraft(true); state.draft = null }
    const project = createProject(uniqueProjectName(data.name || 'Imported construction'))
    project.scene = data.scene
    project.deps = data.deps
    project.annotations = data.annotations
    project.context = data.context || ''
    project.lessonId = data.lessonId || ''
    project.agentTranscript = []
    pruneModel(project)
    state.workspace.projects.push(project)
    state.workspace.activeId = project.id
    loadProjectIntoUI(project)
    saveNow()
    setStatus(`Imported “${project.name}” from ${file.name}.`, 'ok')
  } catch (err) {
    setStatus('Import failed: ' + (err && err.message ? err.message : 'not a valid .geom.cedr datum'), 'error')
  }
}

function applyTheme() {
  const theme = state.workspace && state.workspace.theme === 'dark' ? 'dark' : 'light'
  document.body.classList.toggle('dark', theme === 'dark')
  const btn = $('themeBtn')
  if (btn) {
    btn.textContent = theme === 'dark' ? 'Day' : 'Night'
    btn.setAttribute('aria-pressed', String(theme === 'dark'))
  }
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#101f2b' : '#183f36')
}

function toggleTheme() {
  state.workspace.theme = state.workspace.theme === 'dark' ? 'light' : 'dark'
  applyTheme()
  touch()
}

function desktopLeft() { return typeof matchMedia === 'function' && matchMedia('(min-width: 1220px)').matches }
function desktopRight() { return typeof matchMedia === 'function' && matchMedia('(min-width: 980px)').matches }

function updateDrawerBackdrop() {
  const body = document.body
  const backdrop = $('drawerBackdrop')
  const anyOpen = (!desktopLeft() && body.classList.contains('leftOpen')) || (!desktopRight() && body.classList.contains('rightOpen'))
  if (backdrop) backdrop.hidden = !anyOpen
  body.classList.toggle('drawerOpen', anyOpen)
}

function updatePanelButtons() {
  const leftBtn = $('toggleLeft'), rightBtn = $('toggleRight')
  if (leftBtn) leftBtn.setAttribute('aria-expanded', String(desktopLeft() ? !document.body.classList.contains('hide-left') : document.body.classList.contains('leftOpen')))
  if (rightBtn) rightBtn.setAttribute('aria-expanded', String(desktopRight() ? !document.body.classList.contains('hide-right') : document.body.classList.contains('rightOpen')))
  if (leftBtn) leftBtn.classList.toggle('active', desktopLeft() ? !document.body.classList.contains('hide-left') : document.body.classList.contains('leftOpen'))
  if (rightBtn) rightBtn.classList.toggle('active', desktopRight() ? !document.body.classList.contains('hide-right') : document.body.classList.contains('rightOpen'))
  updateDrawerBackdrop()
}

function toggleLeftPanel() {
  const body = document.body
  if (desktopLeft()) {
    body.classList.toggle('hide-left')
  } else {
    const open = body.classList.toggle('leftOpen')
    if (open && !desktopRight()) body.classList.remove('rightOpen')
  }
  updatePanelButtons()
}

function toggleRightPanel() {
  const body = document.body
  if (desktopRight()) {
    body.classList.toggle('hide-right')
  } else {
    const open = body.classList.toggle('rightOpen')
    if (open) body.classList.remove('leftOpen')
  }
  updatePanelButtons()
}

function hideLeftPanel() {
  if (desktopLeft()) document.body.classList.add('hide-left')
  else document.body.classList.remove('leftOpen')
  updatePanelButtons()
}

function hideRightPanel() {
  if (desktopRight()) document.body.classList.add('hide-right')
  else document.body.classList.remove('rightOpen')
  updatePanelButtons()
}

function closeDrawers() {
  document.body.classList.remove('leftOpen', 'rightOpen')
  updatePanelButtons()
}

// ------------------------------------------------------------------ agent

function agentContextValue() { return $('agentContext') ? $('agentContext').value : '' }

function persistAgentTranscript() {
  if (!state.project) return
  state.project.agentTranscript = state.agent.transcript.slice(-60)
}

function renderTranscript() {
  const box = $('agentTranscript')
  if (!box) return
  if (!state.agent.transcript.length) {
    box.innerHTML = '<p class="emptyItem">Ask a question, plan a construction, or describe an edit. Scene edits are shown for approval before anything changes.</p>'
    return
  }
  box.innerHTML = state.agent.transcript.map(message => {
    const role = message.role === 'you' ? 'you' : message.role === 'system' ? 'system' : 'agent'
    const label = role === 'you' ? 'You' : role === 'system' ? 'System' : 'Agent'
    return `<div class="agentMsg ${role}"><small>${label}</small><div>${esc(message.text)}</div></div>`
  }).join('')
  box.scrollTop = box.scrollHeight
}

function renderAgent() {
  renderTranscript()
  const answer = $('agentAnswer')
  if (answer) {
    if (state.agent.answer) {
      answer.hidden = false
      answer.innerHTML = '<small>Latest answer</small><div></div>'
      answer.querySelector('div').textContent = state.agent.answer
    } else { answer.hidden = true; answer.innerHTML = '' }
  }
  const pendingBox = $('agentPending')
  if (pendingBox) {
    const hasPending = !!state.agent.pending
    pendingBox.hidden = !hasPending
    if (hasPending) {
      $('agentPendingView').textContent = state.agent.pendingText || prettyBlock(state.agent.pending)
      const preview = $('agentPreview')
      if (state.agent.previewText) { preview.hidden = false; preview.textContent = state.agent.previewText }
      else { preview.hidden = true; preview.textContent = '' }
    }
  }
  const approveBtn = $('agentApprove'), denyBtn = $('agentDeny')
  if (approveBtn) approveBtn.disabled = state.agent.busy
  if (denyBtn) denyBtn.disabled = state.agent.busy
  const planView = $('agentPlanView')
  if (planView) {
    if (state.agent.planText) { planView.hidden = false; planView.textContent = state.agent.planText }
    else { planView.hidden = true; planView.textContent = '' }
  }
  const audit = $('agentAudit')
  if (audit) audit.textContent = state.agent.auditRaw ? prettyBlock(state.agent.auditRaw) : 'No agent activity yet.'
  const status = $('agentStatus')
  if (status) status.textContent = state.agent.busy ? 'Working…' : 'Ready'
  const busy = state.agent.busy
  for (const id of ['agentSend', 'agentPlan', 'agentSummarize', 'agentReset']) {
    const btn = $(id)
    if (btn) btn.disabled = busy
  }
  const context = $('agentContext')
  if (context && document.activeElement !== context) context.value = state.project ? state.project.context || '' : ''
}

function stableStringify(value) {
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']'
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableStringify(value[key])).join(',') + '}'
  }
  return JSON.stringify(value)
}

function sceneSignature(scene, deps = {}) {
  const pts = (scene.points || []).map(p => `${p.id}:${fmt(p.x, 6)},${fmt(p.y, 6)}`).sort().join('|')
  const segs = (scene.segments || []).map(s => `${s.id}:${s.a}>${s.b}`).sort().join('|')
  const lines = (scene.lines || []).map(l => `${l.id}:${l.a}>${l.b}`).sort().join('|')
  const circles = (scene.circles || []).map(c => `${c.id}:${c.center}:${deps.circles && deps.circles[c.id] ? 'dep' : fmt(c.r, 6)}`).sort().join('|')
  const polys = (scene.polygons || []).map(g => `${g.id}:${(g.points || []).join('>')}`).sort().join('|')
  const depsSig = stableStringify({ points: deps.points || {}, lines: deps.lines || {}, circles: deps.circles || {} })
  return [pts, segs, lines, circles, polys, depsSig].join('||')
}

// Agent edits arrive as full engine scenes built from materializeScene(), so they
// include computed dependent points, helper line points and echoes of our free
// points. Reconcile them back into the dependency model before adopting.
function reconcileAgentScene(sceneRaw) {
  const incoming = normalizeScene(sceneRaw)
  const current = state.project
  const trial = JSON.parse(cloneModel(current))
  const depPointIds = new Set(Object.keys(trial.deps.points || {}))
  const depLineIds = new Set(Object.keys(trial.deps.lines || {}))
  const currentFree = new Map((trial.scene.points || []).map(p => [p.id, p]))
  const incomingPoints = new Map(incoming.points.map(p => [p.id, p]))
  const points = []
  const keptDepIds = new Set()

  for (const id of depPointIds) {
    const raw = incomingPoints.get(id)
    if (!raw) { delete trial.deps.points[id]; continue }
    const resolved = state.geom && state.geom.pointMap.get(id)
    if (resolved && Math.abs(resolved.x - raw.x) < 1e-6 && Math.abs(resolved.y - raw.y) < 1e-6) {
      keptDepIds.add(id)
    }
  }
  for (const p of incoming.points) {
    if (p.id.startsWith('__geom_')) continue
    if (keptDepIds.has(p.id)) continue
    const prev = currentFree.get(p.id)
    const out = { id: p.id, x: p.x, y: p.y }
    if (prev ? prev.fixed : p.fixed) out.fixed = true
    points.push(out)
  }
  const pointIds = new Set(points.map(p => p.id))
  for (const id of keptDepIds) pointIds.add(id)

  for (const id of depLineIds) {
    if (!incoming.lines.some(l => l.id === id)) delete trial.deps.lines[id]
  }
  trial.scene = {
    points,
    segments: incoming.segments.filter(s => pointIds.has(s.a) && pointIds.has(s.b)),
    lines: incoming.lines.filter(l => !depLineIds.has(l.id) && pointIds.has(l.a) && pointIds.has(l.b)),
    circles: incoming.circles.filter(c => pointIds.has(c.center) || (trial.deps.circles[c.id] && pointIds.has(trial.deps.circles[c.id].center))),
    polygons: incoming.polygons.filter(g => g.points.every(id => pointIds.has(id)))
  }
  // Drop dependency circles for circles the agent removed.
  const circleIds = new Set(trial.scene.circles.map(c => c.id))
  for (const id of Object.keys(trial.deps.circles || {})) if (!circleIds.has(id)) delete trial.deps.circles[id]

  // Convert common engine constructions into local dependencies so they stay
  // draggable and selectable; keep the rest as engine-side constructions.
  const rawConstructions = sceneRaw && typeof sceneRaw === 'object' && Array.isArray(sceneRaw.constructions)
    ? sceneRaw.constructions : []
  const keptConstructions = []
  const sceneLineIds = new Set(trial.scene.lines.map(l => l.id))
  const depLineSet = new Set(Object.keys(trial.deps.lines || {}))
  const lineExists = id => sceneLineIds.has(id) || depLineSet.has(id) || trial.scene.segments.some(s => s.id === id)
  for (const c of rawConstructions) {
    if (!c || typeof c !== 'object') continue
    let converted = false
    const id = typeof c.id === 'string' ? c.id : ''
    if (id && c.type === 'midpoint' && c.a && c.b && !pointIds.has(id) && !Object.prototype.hasOwnProperty.call(trial.deps.points, id)) {
      trial.deps.points[id] = { type: 'midpoint', a: String(c.a), b: String(c.b) }
      converted = true
    } else if (id && (c.type === 'perpendicular' || c.type === 'parallel') && c.through && (c.line || c.ref) &&
               !trial.deps.lines[id] && !sceneLineIds.has(id) && pointIds.has(String(c.through)) && lineExists(String(c.line || c.ref))) {
      trial.deps.lines[id] = { type: c.type, ref: String(c.line || c.ref), through: String(c.through) }
      converted = true
    } else if (id && c.type === 'reflect' && c.point && c.over && !pointIds.has(id) &&
               !Object.prototype.hasOwnProperty.call(trial.deps.points, id) && pointIds.has(String(c.point))) {
      let axis = null
      const over = String(c.over)
      if (over === 'x' || over === 'x-axis') axis = { kind: 'x' }
      else if (over === 'y' || over === 'y-axis') axis = { kind: 'y' }
      else if (lineExists(over)) axis = { kind: 'line', id: over }
      if (axis) { trial.deps.points[id] = { type: 'reflect', src: String(c.point), axis }; converted = true }
    } else if (id && c.type === 'rotate' && c.point && !pointIds.has(id) &&
               !Object.prototype.hasOwnProperty.call(trial.deps.points, id) && pointIds.has(String(c.point))) {
      const center = c.center === undefined || c.center === null || c.center === 'origin' ? null : String(c.center)
      const angle = Number(c.angle ?? c.degrees)
      if (Number.isFinite(angle) && (center === null || pointIds.has(center))) {
        trial.deps.points[id] = { type: 'rotate', src: String(c.point), center, angle }
        converted = true
      }
    } else if (id && c.type === 'translate' && c.point && !pointIds.has(id) &&
               !Object.prototype.hasOwnProperty.call(trial.deps.points, id) && pointIds.has(String(c.point))) {
      const vector = Array.isArray(c.vector) ? c.vector : [c.dx, c.dy]
      const dx = Number(vector[0]), dy = Number(vector[1])
      if (Number.isFinite(dx) && Number.isFinite(dy)) {
        trial.deps.points[id] = { type: 'translate', src: String(c.point), dx, dy }
        converted = true
      }
    }
    if (!converted) keptConstructions.push(JSON.parse(JSON.stringify(c)))
  }
  trial.engineConstructions = keptConstructions
  pruneModel(trial)
  return trial
}

function adoptAgentScene(sceneRaw) {
  let trial
  try { trial = reconcileAgentScene(sceneRaw) } catch { return false }
  const sameScene = sceneSignature(trial.scene, trial.deps) === sceneSignature(state.project.scene, state.project.deps)
  const sameExtras = JSON.stringify(trial.engineConstructions || []) === JSON.stringify(state.project.engineConstructions || [])
  if (sameScene && sameExtras) return false
  if (state.draft) { cancelDraft(true); state.draft = null; if (canvas) canvas.setDraft([]) }
  state.project.scene = trial.scene
  state.project.deps = trial.deps
  state.project.annotations = trial.annotations
  state.project.engineConstructions = trial.engineConstructions || []
  pruneModel(state.project)
  state.selection = null
  commitChange()
  refreshModel()
  scheduleSolve(0)
  return true
}

async function runAgent(action, message = '') {
  if (state.agent.busy || !state.project) return
  const projectId = state.project.id
  const payload = {
    action,
    message: String(message || ''),
    context: agentContextValue(),
    scene: currentEngineScene()
  }
  if (state.agent.session && typeof state.agent.session === 'object') payload.session = state.agent.session
  if (state.agent.workspace && typeof state.agent.workspace === 'object') payload.workspace = state.agent.workspace
  state.agent.busy = true
  renderAgent()
  if (action === 'send' && payload.message) {
    state.agent.transcript = [...state.agent.transcript, { role: 'you', text: payload.message }]
    renderTranscript()
  }
  try {
    const raw = await engineCall('agent', JSON.stringify(payload))
    if (!state.project || state.project.id !== projectId) return
    const result = normalizeAgentResult(raw)
    state.engineReady = true
    state.engineError = ''
    if (result.transcript.length) state.agent.transcript = result.transcript
    else if (result.answer) state.agent.transcript = [...state.agent.transcript, { role: 'agent', text: result.answer }]
    state.agent.answer = result.answer
    state.agent.pending = result.pending
    state.agent.pendingText = result.pendingText
    state.agent.preview = result.preview
    state.agent.previewText = result.previewText
    state.agent.planText = result.planText
    state.agent.auditRaw = { status: result.status, plan: result.plan, memory: result.memory, raw: result.raw }
    if (result.raw && typeof result.raw === 'object') {
      if (result.raw.session && typeof result.raw.session === 'object') {
        state.agent.session = result.raw.session
        state.project.agentSession = result.raw.session
      }
      if (result.raw.workspace && typeof result.raw.workspace === 'object') {
        state.agent.workspace = result.raw.workspace
        state.project.agentWorkspace = result.raw.workspace
      }
    }
    if (result.planText) {
      const audit = $('agentAuditDetails')
      if (audit) audit.open = true
    }
    let sceneApplied = false
    if (result.scene && (action === 'approve' || action === 'send')) {
      sceneApplied = adoptAgentScene(result.scene)
      if (sceneApplied) setStatus('Agent updated the scene.', 'ok')
    }
    persistAgentTranscript()
    touch()
    if (result.status) setStatus(`Agent · ${result.status}${result.pending ? ' · confirmation required' : ''}`, result.pending ? 'info' : 'ok')
    void sceneApplied
  } catch (err) {
    if (!state.project || state.project.id !== projectId) return
    const missing = state.engineMissing || (err && err.message === 'engine-missing')
    const text = missing
      ? 'Agent unavailable: the geometry engine is not loaded.'
      : 'Agent request failed: ' + (err && err.message ? err.message : 'unknown error')
    setStatus(text, 'error')
    state.agent.auditRaw = { error: text }
  } finally {
    if (state.project && state.project.id === projectId) {
      state.agent.busy = false
      renderAgent()
    }
  }
}

// ------------------------------------------------------------------ event wiring

function buildToolButtons() {
  const box = $('toolButtons')
  if (!box) return
  box.innerHTML = ''
  for (const tool of TOOLS) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'tool' + (tool.id === 'select' ? ' active' : '')
    btn.dataset.tool = tool.id
    btn.title = `${tool.name} (${tool.key.toUpperCase()})`
    btn.setAttribute('aria-label', `${tool.name} tool`)
    btn.setAttribute('aria-pressed', String(tool.id === 'select'))
    btn.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true">${ICONS[tool.id] || ''}</svg><span class="tlabel">${esc(tool.label)}</span><kbd>${esc(tool.key.toUpperCase())}</kbd>`
    btn.addEventListener('click', () => setTool(tool.id))
    box.append(btn)
  }
}

function wireEvents() {
  $('projects').addEventListener('change', event => switchProject(event.target.value))
  $('newProject').addEventListener('click', newProject)
  $('projectsManage').addEventListener('click', () => { renderProjectsDialog(); const dialog = $('projectsDialog'); if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '') })
  $('projectRenameForm').addEventListener('submit', event => { event.preventDefault(); renameProject($('projectRenameInput').value) })
  $('exportBtn').addEventListener('click', exportProject)
  $('importBtn').addEventListener('click', () => $('importFile').click())
  $('importFile').addEventListener('change', event => {
    const file = event.target.files && event.target.files[0]
    importFile(file).finally(() => { event.target.value = '' })
  })
  $('themeBtn').addEventListener('click', toggleTheme)
  $('toggleLeft').addEventListener('click', toggleLeftPanel)
  $('toggleRight').addEventListener('click', toggleRightPanel)
  $('closeLeft').addEventListener('click', hideLeftPanel)
  $('closeRight').addEventListener('click', hideRightPanel)
  $('drawerBackdrop').addEventListener('click', closeDrawers)
  $('undoBtn').addEventListener('click', undo)
  $('redoBtn').addEventListener('click', redo)
  $('clearBtn').addEventListener('click', clearCanvas)
  $('snapToggle').addEventListener('change', event => {
    state.snap = event.target.checked
    if (canvas) canvas.setSnap(state.snap)
  })
  $('fitBtn').addEventListener('click', () => { canvas.fit(state.geom); persistView() })
  $('zoomFit').addEventListener('click', () => { canvas.fit(state.geom); persistView() })
  $('zoomIn').addEventListener('click', () => { canvas.zoomBy(1.25); persistView() })
  $('zoomOut').addEventListener('click', () => { canvas.zoomBy(0.8); persistView() })
  $('shortcutsBtn').addEventListener('click', () => { const dialog = $('shortcutsDialog'); if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '') })
  $('shortcutsBtn').title = 'Keyboard shortcuts'

  $('tabLessons').addEventListener('click', () => switchLeftTab('lessons'))
  $('tabTheorems').addEventListener('click', () => switchLeftTab('theorems'))
  $('theoremSearch').addEventListener('input', event => { state.theoremQuery = event.target.value; renderTheorems() })

  $('lessonList').addEventListener('click', event => {
    const btn = event.target.closest('[data-lesson]')
    if (btn) openLesson(btn.dataset.lesson)
  })
  $('lessonDetail').addEventListener('click', event => {
    const target = event.target
    if (!(target instanceof Element)) return
    if (target.closest('#lessonBack')) {
      if (state.project && state.project.lessonId) {
        // Keep the active lesson stored but return to the list view.
        state.lessonView = 'list'
        $('lessonListView').hidden = false
        $('lessonDetail').hidden = true
        renderLessonList()
      }
      return
    }
    if (target.closest('#lessonHintBtn')) {
      const lesson = currentLesson()
      if (lesson && state.lessonHintIndex < lesson.hints.length - 1) {
        state.lessonHintIndex++
        renderLessonDetail()
      }
      return
    }
    if (target.closest('#lessonLoadStart')) { loadLessonSetup('start'); return }
    if (target.closest('#lessonLoadExample')) { loadLessonSetup('example'); return }
    if (target.closest('#lessonBlank')) { loadLessonSetup('blank'); return }
    if (target.closest('#lessonCheckBtn')) {
      updateLessonProgress()
      const lesson = currentLesson()
      if (lesson) {
        const result = evaluateLessonCheck(lessonCheck(lesson), state.geom, state.project)
        setStatus(result.ok ? `Goal check passed: ${result.reason}` : `Not yet: ${result.reason}`, result.ok ? 'ok' : 'info')
      }
    }
  })

  $('theoremList').addEventListener('click', event => {
    const target = event.target
    if (!(target instanceof Element)) return
    const lessonBtn = target.closest('[data-open-lesson]')
    if (lessonBtn) { openLesson(lessonBtn.dataset.openLesson); return }
    const head = target.closest('.theoremHead')
    if (head) {
      const card = head.closest('.theoremCard')
      const body = card && card.querySelector('.theoremBody')
      if (body) {
        const open = body.hidden
        body.hidden = !open
        head.setAttribute('aria-expanded', String(open))
        card.classList.toggle('open', open)
      }
    }
  })

  $('selectionCard').addEventListener('submit', event => {
    if (event.target && event.target.id === 'renameForm') {
      event.preventDefault()
      const input = event.target.querySelector('#renameInput')
      if (input) renameSelection(input.value)
    }
  })

  $('symbolicForm').addEventListener('submit', event => {
    event.preventDefault()
    runSymbolicQuery($('symbolicInput').value)
  })
  $('symbolicResult').addEventListener('click', event => {
    if (event.target.closest && event.target.closest('[data-symbolic-clear]')) {
      $('symbolicInput').value = ''
      state.symbolic = { query: '', text: '', kind: 'info' }
      renderSymbolicResult()
    }
  })

  $('agentContext').addEventListener('input', event => {
    if (!state.project) return
    state.project.context = event.target.value
    touch()
  })
  $('agentForm').addEventListener('submit', event => {
    event.preventDefault()
    const input = $('agentInput')
    const message = input.value.trim()
    if (!message) { input.focus(); return }
    input.value = ''
    runAgent('send', message)
  })
  $('agentPlan').addEventListener('click', () => {
    const input = $('agentInput')
    const typed = input.value.trim()
    const message = typed ? `Plan only — suggest steps without changing the scene: ${typed}` : 'Plan only — suggest the next construction steps for the current scene and lesson.'
    if (typed) input.value = ''
    runAgent('send', message)
  })
  $('agentSummarize').addEventListener('click', () => runAgent('summarize', ''))
  $('agentReset').addEventListener('click', () => {
    state.agent.transcript = []
    state.agent.answer = ''
    state.agent.pending = null
    state.agent.pendingText = ''
    state.agent.preview = null
    state.agent.previewText = ''
    state.agent.planText = ''
    state.agent.auditRaw = null
    state.agent.session = null
    state.agent.workspace = null
    if (state.project) {
      state.project.agentSession = null
      state.project.agentWorkspace = null
    }
    persistAgentTranscript()
    runAgent('reset', '')
  })
  $('agentApprove').addEventListener('click', () => runAgent('approve', ''))
  $('agentDeny').addEventListener('click', () => runAgent('deny', ''))

  document.addEventListener('keydown', handleKeydown)
  window.addEventListener('resize', () => {
    if (desktopLeft() || desktopRight()) {
      document.body.classList.remove('leftOpen', 'rightOpen')
    }
    updatePanelButtons()
  })
  window.addEventListener('pagehide', () => { if (state.saveTimer) saveNow() })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && state.saveTimer) saveNow() })
}

function persistView() {
  if (!state.project || !canvas) return
  state.project.view = canvas.getView()
  touch()
}

function handleKeydown(event) {
  const target = event.target
  const typing = target && target.tagName && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName.toUpperCase()) || target.isContentEditable)
  if (event.key === 'Escape') {
    if (typing) { target.blur(); return }
    if (document.querySelector('dialog[open]')) return
    if (state.draft) {
      cancelDraft(true)
      refreshModel()
      scheduleSolve(0)
      setToolHint(TOOL_HINTS[state.tool])
      setStatus('Cancelled the in-progress construction.', 'info')
      return
    }
    if (document.body.classList.contains('leftOpen') || document.body.classList.contains('rightOpen')) { closeDrawers(); return }
    if (state.tool !== 'select') { setTool('select'); return }
    if (state.selection) setSelection(null)
    return
  }
  if (typing) return
  const mod = event.ctrlKey || event.metaKey
  const key = event.key.toLowerCase()
  if (mod && key === 'z') {
    event.preventDefault()
    if (event.shiftKey) redo(); else undo()
    return
  }
  if (mod && key === 'y') { event.preventDefault(); redo(); return }
  if (mod && key === 's') { event.preventDefault(); saveNow(); setStatus('Workspace saved locally.', 'ok'); return }
  if (event.ctrlKey || event.metaKey || event.altKey) return
  if (event.key === 'Delete' || event.key === 'Backspace') {
    if (state.selection || state.draft) { event.preventDefault(); deleteSelection() }
    return
  }
  if (event.key === 'F2') {
    event.preventDefault()
    if (state.selection) {
      const next = typeof prompt === 'function' ? prompt('New name for ' + state.selection.id, state.selection.id) : null
      if (next != null) renameSelection(next)
    }
    return
  }
  if (event.key === 'Enter') {
    if (state.draft && state.draft.type === 'polygon') { event.preventDefault(); closePolygon(state.draft) }
    return
  }
  if (event.key === '0') { event.preventDefault(); if (canvas) { canvas.fit(state.geom); persistView() } return }
  if (event.key === '+' || event.key === '=') { event.preventDefault(); if (canvas) { canvas.zoomBy(1.25); persistView() } return }
  if (event.key === '-' || event.key === '_') { event.preventDefault(); if (canvas) { canvas.zoomBy(0.8); persistView() } return }
  if (TOOL_KEYS[key]) { event.preventDefault(); setTool(TOOL_KEYS[key]) }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  if (location.protocol !== 'https:' && location.protocol !== 'http:') return
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}

// ------------------------------------------------------------------ boot

function init() {
  state.workspace = loadWorkspace(localStorage)
  state.project = activeProject()
  if (!state.project) { state.project = createProject(); state.workspace.projects = [state.project]; state.workspace.activeId = state.project.id }
  state.catalog = { tools: [], modes: [], theorems: [], lessons: [], identities: [] }

  canvas = new GeometryCanvas($('board'), {
    onClick: handleCanvasClick,
    onDoubleClick: handleDoubleClick,
    onPointerMove: handlePointerMove,
    onPointDragStart: handlePointDragStart,
    onPointDrag: handlePointDrag,
    onPointDragEnd: handlePointDragEnd,
    onViewChange: view => {
      if (!state.project) return
      state.project.view = view
      scheduleSave()
    }
  })
  canvas.setSnap(state.snap)
  canvas.setTool(state.tool)
  setToolHint(TOOL_HINTS.select)

  buildToolButtons()
  wireEvents()
  applyTheme()

  state.agent.transcript = (state.project.agentTranscript || []).slice()
  loadProjectIntoUI(state.project)

  updatePanelButtons()
  registerServiceWorker()
  loadCatalog()
  scheduleSolve(0)

  // Welcome hint on the starter scene.
  if (state.project && state.project.name === 'Welcome construction' && state.project.scene.polygons.length === 1) {
    setStatus('Welcome to Geometry Lab. Drag A, B or C to explore, or pick a tool to construct.', 'info')
  } else {
    setStatus('Ready.', 'info')
  }
}

if (typeof document !== 'undefined') init()
