import { Types } from 'mongoose';

export const LEARNING_NODE_TYPES = [
  'FUNDAMENTAL',
  'SKILL',
  'TOPIC',
  'PROJECT',
  'MILESTONE',
  'OPTIONAL',
  'SPECIALIZATION',
] as const;

export type LearningNodeType = (typeof LEARNING_NODE_TYPES)[number];
export type LearningNodeStatus = 'LOCKED' | 'AVAILABLE' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';

export interface GraphIssue {
  code: string;
  message: string;
  nodeKey?: string;
  connection?: { from: string; to: string };
}

export interface RoadmapNodeLike {
  _id?: unknown;
  id?: unknown;
  nodeKey?: string;
  nodeType?: LearningNodeType;
  title?: string;
  customTitle?: string;
  isRequired?: boolean;
  course?: unknown;
  relatedCourses?: Array<{ course?: unknown; isRequired?: boolean }>;
  prerequisites?: unknown[];
  optionalPrerequisites?: unknown[];
  position?: { x?: number; y?: number };
  requiresCourse?: boolean;
  isPublished?: boolean;
  externalResources?: Array<{ title?: string; url?: string; kind?: string }>;
}

export interface RoadmapNodeProgress {
  nodeKey: string;
  status: LearningNodeStatus;
  startedAt?: Date;
  completedAt?: Date;
  lastAccessedAt?: Date;
  lockedBy?: string[];
}

export function idString(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === 'object') {
    const candidate = value as { _id?: unknown; toHexString?: () => string; toString?: () => string };
    if (candidate._id != null) return idString(candidate._id);
    if (typeof candidate.toHexString === 'function') return candidate.toHexString();
  }
  const result = String(value).trim();
  return result && result !== '[object Object]' ? result : undefined;
}

export function nodeKeyOf(node: RoadmapNodeLike): string | undefined {
  return node.nodeKey || idString(node._id) || idString(node.id);
}

export function flattenRoadmapNodes(stages: any[] = []): RoadmapNodeLike[] {
  return stages.flatMap((stage) => (Array.isArray(stage?.courses) ? stage.courses : []));
}

/** Returns all distinct Homayoon course IDs linked to a roadmap node. */
export function courseIdsForNode(node: RoadmapNodeLike): string[] {
  const ids = [idString(node.course)];
  for (const link of node.relatedCourses || []) ids.push(idString(link.course));
  return [...new Set(ids.filter((id): id is string => !!id))];
}

/**
 * Required Homayoon courses drive completion. The legacy `course` property is
 * kept as the primary required link; additional links may be optional.
 */
export function requiredCourseIdsForNode(node: RoadmapNodeLike): string[] {
  const links = node.relatedCourses || [];
  const required = links
    .filter((link) => link.isRequired !== false)
    .map((link) => idString(link.course))
    .filter((id): id is string => !!id);
  const primary = idString(node.course);
  if (primary && !links.some((link) => idString(link.course) === primary)) required.push(primary);
  return [...new Set(required)];
}

function titleForNode(node: RoadmapNodeLike): string {
  const populatedCourse = node.course && typeof node.course === 'object'
    ? (node.course as { title?: string }).title
    : undefined;
  return String(node.title || node.customTitle || populatedCourse || '').trim();
}

function stringList(values: unknown[]): string[] {
  return values.map(idString).filter((id): id is string => !!id);
}

/**
 * Resolve legacy prerequisite values (historically Course ObjectIds) into
 * stable node keys. A legacy course must identify exactly one roadmap node;
 * ambiguous references are deliberately left unresolved for validation.
 */
export function resolvePrerequisiteKey(
  reference: unknown,
  nodes: RoadmapNodeLike[],
): string | undefined {
  const value = idString(reference);
  if (!value) return undefined;
  const direct = nodes.find((node) => nodeKeyOf(node) === value || idString(node._id) === value);
  if (direct) return nodeKeyOf(direct);

  const matches = nodes.filter((node) => courseIdsForNode(node).includes(value));
  return matches.length === 1 ? nodeKeyOf(matches[0]) : undefined;
}

export function normalizePrerequisiteKeys(stages: any[]): void {
  const nodes = flattenRoadmapNodes(stages);
  for (const node of nodes) {
    node.prerequisites = stringList(node.prerequisites || []).map((reference) =>
      resolvePrerequisiteKey(reference, nodes) || reference,
    );
    node.optionalPrerequisites = stringList(node.optionalPrerequisites || []).map((reference) =>
      resolvePrerequisiteKey(reference, nodes) || reference,
    );
  }
}

/**
 * Graph validation shared by publication and tests. Publication callers should
 * first normalize legacy nodes and then append asynchronous course-reference
 * validation results from the database.
 */
export function validateLearningPathGraph(stages: any[] = []): GraphIssue[] {
  const nodes = flattenRoadmapNodes(stages);
  const issues: GraphIssue[] = [];
  const byKey = new Map<string, RoadmapNodeLike>();
  const courseToKeys = new Map<string, string[]>();

  nodes.forEach((node, index) => {
    const key = nodeKeyOf(node);
    if (!key) {
      issues.push({ code: 'missing-node-key', message: `گره شماره ${index + 1} شناسه پایدار ندارد` });
      return;
    }
    if (byKey.has(key)) {
      issues.push({ code: 'duplicate-node-key', nodeKey: key, message: `شناسه گره «${key}» تکراری است` });
    } else {
      byKey.set(key, node);
    }

    if (!titleForNode(node)) {
      issues.push({ code: 'missing-node-title', nodeKey: key, message: `عنوان گره «${key}» الزامی است` });
    }

    const position = node.position;
    if (!position || !Number.isFinite(Number(position.x)) || !Number.isFinite(Number(position.y)) ||
      Number(position.x) < 0 || Number(position.y) < 0 || Number(position.x) > 10000 || Number(position.y) > 10000) {
      issues.push({ code: 'invalid-position', nodeKey: key, message: `موقعیت گره «${key}» باید مختصات معتبر بین ۰ تا ۱۰۰۰۰ داشته باشد` });
    }

    for (const courseId of courseIdsForNode(node)) {
      const existing = courseToKeys.get(courseId) || [];
      existing.push(key);
      courseToKeys.set(courseId, existing);
    }
  });

  const adjacency = new Map<string, string[]>();

  for (const node of nodes) {
    const to = nodeKeyOf(node);
    if (!to) continue;
    const requiredRefs = stringList(node.prerequisites || []);
    const optionalRefs = stringList(node.optionalPrerequisites || []);
    const allRefs = [...requiredRefs, ...optionalRefs];
    if (new Set(allRefs).size !== allRefs.length) {
      issues.push({ code: 'duplicate-edge', nodeKey: to, message: `پیش‌نیازهای گره «${to}» تکراری هستند` });
    }

    for (const reference of allRefs) {
      let from = byKey.has(reference) ? reference : undefined;
      if (!from) {
        const candidates = courseToKeys.get(reference) || [];
        if (candidates.length === 1) from = candidates[0];
      }
      if (!from) {
        issues.push({
          code: 'invalid-prerequisite',
          nodeKey: to,
          connection: { from: reference, to },
          message: `پیش‌نیاز «${reference}» برای گره «${to}» وجود ندارد یا مبهم است`,
        });
        continue;
      }
      if (from === to) {
        issues.push({
          code: 'self-dependency',
          nodeKey: to,
          connection: { from, to },
          message: `گره «${to}» نمی‌تواند پیش‌نیاز خودش باشد`,
        });
        continue;
      }
      adjacency.set(from, [...(adjacency.get(from) || []), to]);
    }
  }

  // A DAG may have several independent entry points. Nodes without incident
  // edges are valid roots; requiring a single connected component would break
  // legacy stage-based paths and parallel learning tracks.

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const cycleKeys = new Set<string>();
  const visit = (key: string, trail: string[]): void => {
    if (visiting.has(key)) {
      const start = trail.indexOf(key);
      for (const cycleKey of trail.slice(start < 0 ? 0 : start)) cycleKeys.add(cycleKey);
      cycleKeys.add(key);
      return;
    }
    if (visited.has(key)) return;
    visiting.add(key);
    for (const next of adjacency.get(key) || []) visit(next, [...trail, key]);
    visiting.delete(key);
    visited.add(key);
  };
  for (const key of byKey.keys()) visit(key, []);
  for (const key of cycleKeys) {
    issues.push({ code: 'cyclic-dependency', nodeKey: key, message: `وابستگی‌های گره «${key}» بخشی از یک چرخه هستند` });
  }

  for (const [stageIndex, stage] of stages.entries()) {
    if (stage?.branchKey && !String(stage.branchTitle || '').trim()) {
      issues.push({ code: 'invalid-branch', message: `عنوان شاخه مرحله ${stageIndex + 1} الزامی است` });
    }
  }

  return issues;
}

export interface CalculatedNodeProgress extends RoadmapNodeProgress {
  prerequisites: string[];
  optionalPrerequisites: string[];
  required: boolean;
  stageIndex: number;
}

export interface CalculatedRoadmapProgress {
  nodes: CalculatedNodeProgress[];
  progress: number;
  completedRequiredNodes: number;
  totalRequiredNodes: number;
  availableNodeKeys: string[];
  inProgressNodeKeys: string[];
  completedNodeKeys: string[];
  currentStageIndex: number;
}

/**
 * Deterministic roadmap state calculator. Course completion IDs must come from
 * the platform's Enrollment collection, never from a client-supplied flag.
 */
export function calculateRoadmapProgress(
  stages: any[] = [],
  completedCourseIds: Iterable<string>,
  priorProgress: Array<{ nodeKey: string; status?: LearningNodeStatus; startedAt?: Date; completedAt?: Date; lastAccessedAt?: Date }> = [],
): CalculatedRoadmapProgress {
  const completedCourses = new Set([...completedCourseIds].map(String));
  const previousByKey = new Map(priorProgress.map((state) => [state.nodeKey, state]));
  const nodes = flattenRoadmapNodes(stages);
  const completedNodeKeys = new Set<string>();

  // Course completion is authoritative, but a completed course behind an
  // incomplete mandatory prerequisite must not advance the roadmap. Iterate
  // to a fixed point so stages can be stored in any visual order.
  for (let pass = 0; pass < nodes.length; pass++) {
    let changed = false;
    for (const node of nodes) {
      const key = nodeKeyOf(node);
      if (!key || completedNodeKeys.has(key)) continue;
      const requiredCourses = requiredCourseIdsForNode(node);
      if (!requiredCourses.length || !requiredCourses.every((courseId) => completedCourses.has(courseId))) continue;
      const prerequisitesComplete = stringList(node.prerequisites || []).every((reference) => {
        const resolved = resolvePrerequisiteKey(reference, nodes) || reference;
        return completedNodeKeys.has(resolved);
      });
      if (!prerequisitesComplete) continue;
      completedNodeKeys.add(key);
      changed = true;
    }
    if (!changed) break;
  }

  const calculated: CalculatedNodeProgress[] = [];
  let currentStageIndex = Math.max(0, stages.length - 1);
  let foundCurrentStage = false;
  let completedRequiredNodes = 0;
  let totalRequiredNodes = 0;

  stages.forEach((stage, stageIndex) => {
    for (const node of Array.isArray(stage?.courses) ? stage.courses : []) {
      const key = nodeKeyOf(node);
      if (!key) continue;
      const prerequisites = stringList(node.prerequisites || []);
      const optionalPrerequisites = stringList(node.optionalPrerequisites || []);
      const previous = previousByKey.get(key);
      const isCompleted = completedNodeKeys.has(key);
      const prerequisitesComplete = prerequisites.every((reference) => {
        const resolved = resolvePrerequisiteKey(reference, nodes) || reference;
        return completedNodeKeys.has(resolved);
      });
      const status: LearningNodeStatus = isCompleted
        ? 'COMPLETED'
        : prerequisitesComplete
          ? previous?.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'AVAILABLE'
          : 'LOCKED';

      if (node.isRequired !== false) {
        totalRequiredNodes++;
        if (isCompleted) completedRequiredNodes++;
        if (!foundCurrentStage && !isCompleted) {
          currentStageIndex = stageIndex;
          foundCurrentStage = true;
        }
      }

      calculated.push({
        nodeKey: key,
        status,
        prerequisites,
        optionalPrerequisites,
        required: node.isRequired !== false,
        stageIndex,
        ...(previous?.startedAt ? { startedAt: previous.startedAt } : {}),
        ...(previous?.lastAccessedAt ? { lastAccessedAt: previous.lastAccessedAt } : {}),
        ...(isCompleted ? { completedAt: previous?.completedAt || new Date() } : {}),
      });
    }
  });

  const completed = calculated.filter((node) => node.status === 'COMPLETED').map((node) => node.nodeKey);
  const available = calculated.filter((node) => node.status === 'AVAILABLE').map((node) => node.nodeKey);
  const inProgress = calculated.filter((node) => node.status === 'IN_PROGRESS').map((node) => node.nodeKey);

  return {
    nodes: calculated,
    progress: totalRequiredNodes ? Math.round((completedRequiredNodes / totalRequiredNodes) * 100) : 0,
    completedRequiredNodes,
    totalRequiredNodes,
    availableNodeKeys: available,
    inProgressNodeKeys: inProgress,
    completedNodeKeys: completed,
    currentStageIndex,
  };
}

export function createStableNodeKey(): string {
  return `node_${new Types.ObjectId().toHexString()}`;
}
