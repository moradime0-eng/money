// backend/src/controllers/learningPathController.ts

import { Request, Response } from 'express';
import { Types } from 'mongoose';
import LearningPath from '../models/LearningPath';
import LearningPathVersion from '../models/LearningPathVersion';
import LearningPathEnrollment from '../models/LearningPathEnrollment';
import Category from '../models/Category';
import Course from '../models/Course';
import Enrollment from '../models/Enrollment';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { asyncHandler } from '../middlewares/asyncHandler';
import { uploadToCloudinary } from '../config/cloudinary';
import { LearningPathProgressService } from '../services/learningPathProgress.service';
import {
  createStableNodeKey,
  flattenRoadmapNodes,
  normalizePrerequisiteKeys,
  nodeKeyOf,
  validateLearningPathGraph,
  courseIdsForNode,
  requiredCourseIdsForNode,
  type GraphIssue,
} from '../services/learningPathGraph.service';
import fs from 'fs';

// ────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────

function isValidMongoId(id: any): boolean {
  if (!id) return false;
  try {
    const str = typeof id === 'object' && id._id ? String(id._id) : String(id);
    return /^[0-9a-fA-F]{24}$/.test(str);
  } catch {
    return false;
  }
}

function cleanId(id: any): string | undefined {
  if (!id) return undefined;
  try {
    const str = typeof id === 'object' && id._id ? String(id._id) : String(id);
    return /^[0-9a-fA-F]{24}$/.test(str) ? str : undefined;
  } catch {
    return undefined;
  }
}

// ✅ FIX: Escape regex for safe search
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ✅ FIX: Whitelist of allowed sort fields
const ALLOWED_SORTS = new Set([
  '-createdAt', 'createdAt',
  '-enrolledStudents', 'enrolledStudents',
  'title', '-title',
  '-totalCourses', 'totalCourses',
  '-averageRating', 'averageRating',
  'displayOrder', '-displayOrder',
]);
function safeSort(sort: any, fallback = '-createdAt'): string {
  return typeof sort === 'string' && ALLOWED_SORTS.has(sort) ? sort : fallback;
}


function safePagination(query: any, defaultLimit = 12): { page: number; limit: number; skip: number } {
  const rawPage = parseInt(String(query.page ?? ''), 10);
  const rawLimit = parseInt(String(query.limit ?? ''), 10);

  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : defaultLimit;

  return { page, limit, skip: (page - 1) * limit };
}

function safeTextList(value: unknown, maxItems = 40, maxLength = 500): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? '').trim().slice(0, maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
}

function textId(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === 'object') return cleanId(value);
  const id = String(value).trim();
  return id && id.length <= 100 ? id : undefined;
}

/** Whitelist and normalize the legacy stages/courses into graph nodes. */
function sanitizeStages(stages: any[]): any[] {
  if (!Array.isArray(stages)) return [];
  if (stages.length > 100) throw ApiError.badRequest('تعداد مرحله‌ها نمی‌تواند بیشتر از ۱۰۰ باشد');

  return stages.map((rawStage, stageIndex) => {
    const rawNodes = Array.isArray(rawStage?.courses) ? rawStage.courses : [];
    if (rawNodes.length > 500) throw ApiError.badRequest('تعداد گره‌های هر مرحله نمی‌تواند بیشتر از ۵۰۰ باشد');
    const stageOrder = Number.isFinite(Number(rawStage?.order)) ? Number(rawStage.order) : stageIndex;
    const stageId = cleanId(rawStage?._id);
    const branchKey = typeof rawStage?.branchKey === 'string' ? rawStage.branchKey.trim().slice(0, 80) : '';

    const nodes = rawNodes.map((rawNode: any, nodeIndex: number) => {
      if (rawNode?.course != null && !cleanId(rawNode.course)) {
        throw ApiError.badRequest(`شناسه دوره در گره ${nodeIndex + 1} مرحله ${stageIndex + 1} نامعتبر است`);
      }
      const rawLinks = Array.isArray(rawNode?.relatedCourses) ? rawNode.relatedCourses : [];
      const relatedCourses = rawLinks.map((link: any, linkIndex: number) => {
        if (!cleanId(link?.course ?? link)) {
          throw ApiError.badRequest(`شناسه دوره ${linkIndex + 1} در گره ${nodeIndex + 1} نامعتبر است`);
        }
        return {
          course: cleanId(link?.course ?? link),
          order: Number.isFinite(Number(link?.order)) ? Math.max(0, Number(link.order)) : linkIndex,
          isRequired: link?.isRequired !== false,
        };
      });
      const primaryCourse = cleanId(rawNode?.course) || relatedCourses[0]?.course;
      if (primaryCourse && !relatedCourses.some((link: any) => link.course === primaryCourse)) {
        relatedCourses.unshift({ course: primaryCourse, order: 0, isRequired: true });
      }

      const rawPosition = rawNode?.position || {};
      const suppliedX = Number(rawPosition.x);
      const suppliedY = Number(rawPosition.y);
      const hasPosition = Number.isFinite(suppliedX) && Number.isFinite(suppliedY) &&
        !(suppliedX === 0 && suppliedY === 0 && (stageOrder > 0 || nodeIndex > 0));
      const nodeId = cleanId(rawNode?._id);
      const nodeKey = typeof rawNode?.nodeKey === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,99}$/.test(rawNode.nodeKey)
        ? rawNode.nodeKey
        : nodeId || createStableNodeKey();
      const allowedTypes = ['FUNDAMENTAL', 'SKILL', 'TOPIC', 'PROJECT', 'MILESTONE', 'OPTIONAL', 'SPECIALIZATION'];
      const nodeType = allowedTypes.includes(rawNode?.nodeType) ? rawNode.nodeType : 'SKILL';
      const allowedDifficulty = ['beginner', 'intermediate', 'advanced'];
      const resources = (Array.isArray(rawNode?.externalResources) ? rawNode.externalResources : [])
        .slice(0, 30)
        .map((resource: any) => ({
          title: String(resource?.title || '').trim().slice(0, 160),
          url: String(resource?.url || '').trim().slice(0, 2048),
          kind: String(resource?.kind || '').trim().slice(0, 40) || undefined,
        }))
        .filter((resource: any) => resource.title && resource.url);

      const result: any = {
        nodeKey,
        nodeType,
        title: String(rawNode?.title || rawNode?.customTitle || '').trim().slice(0, 200),
        slug: String(rawNode?.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 120) || undefined,
        description: String(rawNode?.description || rawNode?.customDescription || '').slice(0, 5000),
        ...(primaryCourse ? { course: primaryCourse } : {}),
        relatedCourses,
        order: Number.isFinite(Number(rawNode?.order)) ? Math.max(0, Number(rawNode.order)) : nodeIndex,
        isRequired: rawNode?.isRequired !== false,
        prerequisites: Array.isArray(rawNode?.prerequisites) ? rawNode.prerequisites.map(textId).filter(Boolean) : [],
        optionalPrerequisites: Array.isArray(rawNode?.optionalPrerequisites) ? rawNode.optionalPrerequisites.map(textId).filter(Boolean) : [],
        estimatedDuration: Math.max(0, Math.min(31536000, Number(rawNode?.estimatedDuration) || 0)),
        ...(allowedDifficulty.includes(rawNode?.difficulty) ? { difficulty: rawNode.difficulty } : {}),
        learningObjectives: safeTextList(rawNode?.learningObjectives, 40, 500),
        externalResources: resources,
        practicalAssignments: safeTextList(rawNode?.practicalAssignments, 40, 1000),
        completionCriteria: safeTextList(rawNode?.completionCriteria, 40, 500),
        requiresCourse: rawNode?.requiresCourse === true,
        isPublished: rawNode?.isPublished !== false,
        branchKey: String(rawNode?.branchKey || '').trim().slice(0, 80) || undefined,
        position: hasPosition ? { x: suppliedX, y: suppliedY } : { x: 150 + stageOrder * 330, y: 120 + nodeIndex * 150 },
        customTitle: String(rawNode?.customTitle || '').trim().slice(0, 200) || undefined,
        customDescription: String(rawNode?.customDescription || '').slice(0, 5000) || undefined,
      };
      if (nodeId) result._id = nodeId;
      return result;
    });

    const stage: any = {
      title: String(rawStage?.title || `مرحله ${stageIndex + 1}`).trim().slice(0, 100),
      description: String(rawStage?.description || '').slice(0, 10000),
      icon: String(rawStage?.icon || '📚').slice(0, 10),
      color: /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(rawStage?.color || '')) ? rawStage.color : '#a435f0',
      order: stageOrder,
      branchKey: branchKey || undefined,
      branchTitle: String(rawStage?.branchTitle || '').trim().slice(0, 100) || undefined,
      courses: nodes,
    };
    if (rawStage?.milestone?.title?.trim()) {
      stage.milestone = {
        title: String(rawStage.milestone.title).trim().slice(0, 100),
        description: String(rawStage.milestone.description || '').slice(0, 500),
        badge: String(rawStage.milestone.badge || '🏆').slice(0, 10),
      };
    }
    if (stageId) stage._id = stageId;
    return stage;
  });
}

/**
 * ⚠️ FIX MEDIUM: پس از هر تغییر در ساختار مراحل (افزودن/حذف/جابه‌جایی دوره)،
 * شاخص مرحله‌ی جاری و درصد پیشرفت ثبت‌نام‌کننده‌ها به ایندکس نامعتبر اشاره می‌کرد.
 * این تابع همه‌ی ثبت‌نام‌های آن مسیر را دوباره محاسبه می‌کند.
 */
async function savePathRevision(path: any): Promise<void> {
  path.revision = (path.revision || 0) + 1;
  try {
    await path.save();
  } catch (error: any) {
    if (error.name === 'VersionError') throw ApiError.conflict('مسیر هم‌زمان توسط مدیر دیگری تغییر کرده است');
    throw error;
  }
}

async function syncEnrollmentsAfterStageChange(learningPathId: string) {
  try {
    const path = await LearningPath.findById(learningPathId).select('status').lean();
    // Published learners are pinned to immutable content. Draft edits cannot
    // change their progress, so avoid one recalculation/query per enrollment.
    if (!path || path.status === 'published' || path.status === 'archived') return;

    const enrollments = await LearningPathEnrollment.find({ learningPath: learningPathId }).select('_id');
    for (const enrollment of enrollments) {
      await LearningPathProgressService.recalculateProgress(enrollment._id);
    }
  } catch (err: any) {
    // نباید باعث شکست عملیات اصلی شود؛ فقط لاگ می‌کنیم
    console.error('❌ [syncEnrollmentsAfterStageChange]:', err.message);
  }
}

/**
 * ⚠️ FIX SECURITY: ویلست فیلدها برای عملیات مرحله (جلوگیری از Mass Assignment)
 */
function sanitizeStageInput(body: any): any {
  const allowed = ['title', 'description', 'icon', 'color', 'branchKey', 'branchTitle'];
  const stage: any = {};
  for (const key of allowed) {
    if (body[key] !== undefined) stage[key] = body[key];
  }
  if (body.title) stage.title = String(body.title).trim().slice(0, 100);
  if (body.description) stage.description = String(body.description).slice(0, 10000);
  if (body.branchKey !== undefined) stage.branchKey = String(body.branchKey || '').trim().slice(0, 80) || undefined;
  if (body.branchTitle !== undefined) stage.branchTitle = String(body.branchTitle || '').trim().slice(0, 100) || undefined;

  if (body.milestone?.title?.trim()) {
    stage.milestone = {
      title: String(body.milestone.title).trim().slice(0, 100),
      description: String(body.milestone.description || '').slice(0, 500),
      badge: body.milestone.badge || '🏆',
    };
  }
  return stage;
}

const PATH_FIELDS = [
  'title', 'subtitle', 'shortDescription', 'description', 'coverImage', 'thumbnail', 'icon',
  'difficulty', 'tags', 'targetAudience', 'requiredKnowledge', 'learningOutcomes',
  'hasCertificate', 'certificateTitle', 'isFeatured', 'displayOrder',
] as const;

function sanitizePathFields(input: any): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of PATH_FIELDS) {
    if (input?.[key] === undefined) continue;
    const value = input[key];
    if (['tags', 'targetAudience', 'requiredKnowledge', 'learningOutcomes'].includes(key)) {
      result[key] = safeTextList(value, 100, 500);
    } else if (['hasCertificate', 'isFeatured'].includes(key)) {
      result[key] = value === true || value === 'true';
    } else if (key === 'displayOrder') {
      result[key] = Math.max(0, Math.min(100000, Number(value) || 0));
    } else if (key === 'coverImage' || key === 'thumbnail') {
      result[key] = typeof value === 'string' ? value.trim().slice(0, 2048) : '';
    } else {
      result[key] = typeof value === 'string' ? value.trim() : value;
    }
  }
  if (input?.category !== undefined) {
    const category = cleanId(input.category);
    if (category) result['category'] = category;
    else if (input.category === '' || input.category === null) result['category'] = null;
    else throw ApiError.badRequest('شناسه دسته‌بندی نامعتبر است');
  }
  if (Array.isArray(input?.stages)) result['stages'] = sanitizeStages(input.stages);
  return result;
}

function normalizeGraph(path: any): void {
  path.stages = sanitizeStages(path.stages || []);
  normalizePrerequisiteKeys(path.stages);
}

function buildSnapshot(path: any): Record<string, unknown> {
  const source = path.toObject ? path.toObject({ depopulate: true, virtuals: false }) : path;
  const stages = sanitizeStages(source.stages || []);
  normalizePrerequisiteKeys(stages);
  const courseIds = new Set(flattenRoadmapNodes(stages).flatMap(courseIdsForNode));
  return {
    title: source.title,
    slug: source.slug,
    subtitle: source.subtitle || '',
    description: source.description || '',
    shortDescription: source.shortDescription || '',
    coverImage: source.coverImage || '',
    thumbnail: source.thumbnail || '',
    icon: source.icon || '🛤️',
    stages,
    difficulty: source.difficulty || 'mixed',
    category: source.category || undefined,
    tags: source.tags || [],
    targetAudience: source.targetAudience || [],
    requiredKnowledge: source.requiredKnowledge || [],
    learningOutcomes: source.learningOutcomes || [],
    estimatedTotalDuration: stages.reduce((sum: number, stage: any) =>
      sum + stage.courses.reduce((nodeSum: number, node: any) => nodeSum + (Number(node.estimatedDuration) || 0), 0), 0),
    totalCourses: courseIds.size,
    hasCertificate: !!source.hasCertificate,
    certificateTitle: source.certificateTitle || '',
    isFeatured: !!source.isFeatured,
    displayOrder: Number(source.displayOrder) || 0,
  };
}

async function validatePath(path: any, requireComplete: boolean): Promise<GraphIssue[]> {
  normalizeGraph(path);
  const nodes = flattenRoadmapNodes(path.stages || []);
  const courseIds = [...new Set(nodes.flatMap(courseIdsForNode))];
  const courseDocs = courseIds.length
    ? await Course.find({ _id: { $in: courseIds } }).select('_id title status').lean()
    : [];
  const coursesById = new Map(courseDocs.map((course: any) => [course._id.toString(), course]));
  const courseOwnership = new Map(courseIds.map((id) => [id, 0]));
  for (const node of nodes) {
    for (const id of courseIdsForNode(node)) courseOwnership.set(id, (courseOwnership.get(id) || 0) + 1);
  }
  const issues = validateLearningPathGraph(path.stages || []);
  const requiredPrerequisiteKeys = new Set(nodes.flatMap((node) =>
    (node.prerequisites || []).map((reference) => String(reference)),
  ));

  for (const node of nodes) {
    const key = nodeKeyOf(node);
    if (!key) continue;
    if (!String(node.title || node.customTitle || '').trim()) {
      const linkedCourse = node.course && typeof node.course === 'object'
        ? (node.course as any)
        : coursesById.get(String(node.course));
      if (linkedCourse?.title) node.title = linkedCourse.title;
    }
    if (node.requiresCourse && !courseIdsForNode(node).length) {
      issues.push({ code: 'required-course-missing', nodeKey: key, message: `برای گره «${key}» انتخاب دوره الزامی است` });
    }
    if (requireComplete && node.isRequired !== false && !requiredCourseIdsForNode(node).length) {
      issues.push({ code: 'missing-completion-source', nodeKey: key, message: `گره اجباری «${node.title || key}» باید دست‌کم یک دوره اجباری داشته باشد؛ گره بدون دوره را اختیاری کنید` });
    }
    if (requireComplete && requiredPrerequisiteKeys.has(key) && !requiredCourseIdsForNode(node).length) {
      issues.push({ code: 'missing-prerequisite-completion-source', nodeKey: key, message: `گره «${node.title || key}» پیش‌نیاز اجباری است و باید با تکمیل دست‌کم یک دوره قابل‌تکمیل باشد` });
    }
    const nodeCourseIds = courseIdsForNode(node);
    const relatedCourseIds = (node.relatedCourses || []).map((link: any) => cleanId(link.course)).filter(Boolean);
    if (new Set(relatedCourseIds).size !== relatedCourseIds.length) {
      issues.push({ code: 'duplicate-course-link', nodeKey: key, message: `دوره‌ای در گره «${key}» بیش از یک‌بار پیوند شده است` });
    }
    if (nodeCourseIds.some((id) => (courseOwnership.get(id) || 0) > 1)) {
      issues.push({ code: 'duplicate-course-assignment', nodeKey: key, message: `یک دوره نمی‌تواند هم‌زمان به چند گره مستقل متصل باشد (گره «${key}»)` });
    }
    if (node.isPublished === false) {
      issues.push({ code: 'unpublished-node', nodeKey: key, message: `گره «${node.title || key}» در وضعیت پیش‌نویس است` });
    }
    for (const id of nodeCourseIds) {
      const course = coursesById.get(id);
      if (!course) {
        issues.push({ code: 'missing-course-reference', nodeKey: key, message: `دوره مرتبط با گره «${key}» حذف شده یا وجود ندارد` });
      } else if (requireComplete && course.status !== 'published') {
        issues.push({ code: 'unpublished-course', nodeKey: key, message: `دوره «${course.title}» مرتبط با گره «${key}» منتشر نشده است` });
      }
    }
    for (const resource of node.externalResources || []) {
      try {
        const url = new URL(String(resource.url));
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('invalid protocol');
      } catch {
        issues.push({ code: 'invalid-resource-url', nodeKey: key, message: `نشانی منبع خارجی گره «${key}» باید HTTP یا HTTPS باشد` });
      }
    }
  }

  if (requireComplete) {
    if (!String(path.title || '').trim()) issues.push({ code: 'missing-path-title', message: 'عنوان مسیر الزامی است' });
    if (!String(path.shortDescription || '').trim()) issues.push({ code: 'missing-path-summary', message: 'خلاصه مسیر الزامی است' });
    if (!String(path.description || '').trim()) issues.push({ code: 'missing-path-description', message: 'توضیحات مسیر الزامی است' });
    if (!(path.stages || []).length) issues.push({ code: 'missing-stage', message: 'مسیر باید دست‌کم یک مرحله داشته باشد' });
    if (!nodes.length) issues.push({ code: 'missing-node', message: 'مسیر باید دست‌کم یک گره یادگیری داشته باشد' });
    if (nodes.length && !nodes.some((node) => node.isRequired !== false)) {
      issues.push({ code: 'missing-required-node', message: 'مسیر باید دست‌کم یک گره اجباری و قابل‌تکمیل داشته باشد' });
    }
  }

  return issues;
}

async function validateSafeDraftGraph(path: any): Promise<void> {
  const issues = await validatePath(path, false);
  const blocking = issues.filter((issue) => [
    'missing-node-key', 'duplicate-node-key', 'invalid-position', 'invalid-prerequisite',
    'duplicate-edge', 'self-dependency', 'cyclic-dependency', 'missing-course-reference',
    'duplicate-course-assignment', 'duplicate-course-link', 'invalid-resource-url',
  ].includes(issue.code));
  if (blocking.length) {
    throw ApiError.badRequest('نقشه راه ساختار نامعتبر دارد', blocking);
  }
}

function validationMessage(issues: GraphIssue[]): string {
  return issues.map((issue) => issue.message).join('؛ ');
}

function publishedSnapshotOf(path: any): any {
  return path?.publishedSnapshot || path;
}

/**
 * Preserve the currently served content the first time a legacy published path
 * enters draft editing/versioned publishing. This also creates a history row
 * for the active version so existing learners can be pinned before the draft
 * is changed. Draft-only paths are left untouched.
 */
async function ensureCurrentPublishedSnapshot(
  path: any,
  publishedBy: string | Types.ObjectId,
): Promise<number | undefined> {
  if (!['published', 'archived'].includes(path?.status)) return undefined;

  const storedVersion = Number(path.publishedVersion);
  const currentVersion = Number.isInteger(storedVersion) && storedVersion > 0 ? storedVersion : 1;
  let versionRecord = await LearningPathVersion.findOne({
    learningPath: path._id,
    version: currentVersion,
  }).select('snapshot').lean();
  const snapshot = versionRecord?.snapshot || path.publishedSnapshot || buildSnapshot(path);

  if (!versionRecord) {
    const record = new LearningPathVersion({
      learningPath: path._id,
      version: currentVersion,
      revision: Number(path.revision) || 0,
      snapshot,
      publishedBy,
      publishedAt: path.publishedAt || path.updatedAt || new Date(),
      releaseNotes: 'Legacy publication snapshot',
      ...(path.tenant ? { tenant: path.tenant } : {}),
    });
    try {
      await record.save();
      versionRecord = { snapshot } as any;
    } catch (error: any) {
      if (error?.code !== 11000) throw error;
      versionRecord = await LearningPathVersion.findOne({
        learningPath: path._id,
        version: currentVersion,
      }).select('snapshot').lean();
      if (!versionRecord?.snapshot) throw error;
    }
  }

  path.publishedSnapshot = versionRecord?.snapshot || snapshot;
  path.markModified?.('publishedSnapshot');
  path.publishedVersion = currentVersion;
  return currentVersion;
}

async function pinUnversionedEnrollments(pathId: string | Types.ObjectId, version: number): Promise<void> {
  await LearningPathEnrollment.updateMany(
    {
      learningPath: pathId,
      $or: [
        { learningPathVersion: { $exists: false } },
        { learningPathVersion: null },
        { learningPathVersion: 0 },
      ],
    },
    { $set: { learningPathVersion: version } },
  );
}

async function publishPathDocument(path: any, publishedBy: string | Types.ObjectId, releaseNotes = '', expectedRevision?: number): Promise<any> {
  if (typeof expectedRevision === 'number' && expectedRevision !== path.revision) {
    throw ApiError.conflict('مسیر در نشست دیگری تغییر کرده است؛ صفحه را تازه‌سازی و تغییرات را بازبینی کنید');
  }
  const issues = await validatePath(path, true);
  if (issues.length) {
    throw ApiError.badRequest(`انتشار مسیر ممکن نیست: ${validationMessage(issues)}`, issues);
  }

  const nextVersion = (path.publishedVersion || 0) + 1;
  const snapshot = buildSnapshot(path);
  const versionRecord = new LearningPathVersion({
    learningPath: path._id,
    version: nextVersion,
    revision: path.revision || 0,
    snapshot,
    publishedBy,
    publishedAt: new Date(),
    releaseNotes: String(releaseNotes || '').trim().slice(0, 1000) || undefined,
    ...(path.tenant ? { tenant: path.tenant } : {}),
  });
  try {
    await versionRecord.save();
  } catch (error: any) {
    if (error?.code === 11000 || error?.name === 'VersionError') {
      throw ApiError.conflict('نسخه جدید هم‌زمان منتشر شده است؛ مسیر را تازه‌سازی کنید');
    }
    throw error;
  }

  try {
    path.publishedSnapshot = snapshot;
    path.markModified('publishedSnapshot');
    path.publishedVersion = nextVersion;
    path.status = 'published';
    path.publishedAt = new Date();
    path.revision = (path.revision || 0) + 1;
    await path.save();
  } catch (error: any) {
    await versionRecord.deleteOne().catch(() => undefined);
    if (error.name === 'VersionError') {
      throw ApiError.conflict('مسیر هم‌زمان توسط مدیر دیگری تغییر کرده است؛ پیش از انتشار نسخه را تازه‌سازی کنید');
    }
    throw error;
  }
  return { path, version: versionRecord };
}

async function materializePublicPath(path: any, snapshotOverride?: any, versionOverride?: number): Promise<any> {
  const snapshot = snapshotOverride || publishedSnapshotOf(path);
  const publicStages = sanitizeStages(snapshot.stages || []);
  const ids = [...new Set(flattenRoadmapNodes(publicStages).flatMap(courseIdsForNode))]
    .filter((id) => isValidMongoId(id));
  const courses = ids.length
    ? await Course.find({ _id: { $in: ids }, status: 'published' })
        .select('title slug thumbnail price discountPrice isFree averageRating totalStudents totalDuration totalLectures instructor level')
        .populate('instructor', 'fullName avatar')
        .lean()
    : [];
  const coursesById = new Map(courses.map((course: any) => [course._id.toString(), course]));

  for (const stage of publicStages) {
    for (const node of stage.courses) {
      const primaryId = cleanId(node.course);
      node.course = primaryId ? coursesById.get(primaryId) || null : undefined;
      node.relatedCourses = (node.relatedCourses || []).flatMap((link: any) => {
        const id = cleanId(link.course);
        const course = id ? coursesById.get(id) : undefined;
        return course ? [{ ...link, course }] : [];
      });
    }
  }

  const categoryId = cleanId(snapshot.category);
  const category = categoryId
    ? await Category.findById(categoryId).select('name slug icon').lean()
    : null;
  return {
    ...snapshot,
    _id: path._id,
    status: path.status,
    revision: path.revision,
    publishedVersion: versionOverride || path.publishedVersion || 1,
    publishedAt: path.publishedAt,
    enrolledStudents: path.enrolledStudents,
    completionRate: path.completionRate,
    averageRating: path.averageRating,
    totalRatings: path.totalRatings,
    createdBy: path.createdBy,
    category,
    stages: publicStages,
  };
}

// ════════════════════════════════════════════
// POST /api/v1/learning-paths
// ════════════════════════════════════════════
export const createLearningPath = asyncHandler(async (req: Request, res: Response) => {
  const pathData: any = sanitizePathFields(req.body);
  pathData.stages = pathData.stages || [];
  pathData.createdBy = (req as any).user._id;
  pathData.status = 'draft';
  pathData.revision = 0;
  pathData.publishedVersion = 0;

  await validateSafeDraftGraph(pathData);
  let path;
  try {
    path = await LearningPath.create(pathData);
  } catch (error: any) {
    if (error.name === 'ValidationError') {
      throw ApiError.badRequest(Object.values(error.errors).map((item: any) => item.message).join('، '));
    }
    throw error;
  }

  const populated = await LearningPath.findById(path._id)
    .populate('category', 'name slug icon')
    .populate('stages.courses.course', 'title slug thumbnail status')
    .populate('stages.courses.relatedCourses.course', 'title slug thumbnail status')
    .maxTimeMS(10000);
  return ApiResponse.created(res, populated, 'مسیر یادگیری با موفقیت ایجاد شد');
});

// ════════════════════════════════════════════
// PUT /api/v1/learning-paths/:id
// ✅ FIX #35: Use findById + save() to trigger pre('save') hook
// ✅ FIX #9: Strip status field to prevent bypass
// ════════════════════════════════════════════
export const updateLearningPath = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یادگیری یافت نشد');

  const expectedRevision = Number(req.body?.revision);
  if (Number.isFinite(expectedRevision) && expectedRevision !== path.revision) {
    throw ApiError.conflict('این مسیر در دستگاه دیگری تغییر کرده است؛ نسخه را دوباره بارگذاری و تغییرات را ادغام کنید');
  }

  const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);
  const updateData = sanitizePathFields(req.body);
  Object.assign(path, updateData);
  await validateSafeDraftGraph(path);
  path.revision = (path.revision || 0) + 1;

  try {
    await path.save();
  } catch (error: any) {
    if (error.name === 'VersionError') {
      throw ApiError.conflict('ذخیره هم‌زمان انجام شده است؛ صفحه را بارگذاری مجدد کنید');
    }
    if (error.name === 'ValidationError') {
      throw ApiError.badRequest(Object.values(error.errors).map((item: any) => item.message).join('، '));
    }
    if (error.name === 'CastError') throw ApiError.badRequest(`شناسه نامعتبر: ${error.value}`);
    throw error;
  }
  if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);

  const populated = await LearningPath.findById(path._id)
    .populate('category', 'name slug icon')
    .populate('stages.courses.course', 'title slug thumbnail status')
    .populate('stages.courses.relatedCourses.course', 'title slug thumbnail status')
    .maxTimeMS(15000);
  return ApiResponse.success(res, populated, 'مسیر یادگیری به‌روزرسانی شد');
});

// ════════════════════════════════════════════
// GET /api/v1/learning-paths
// ✅ FIX #1: Replace $text with $regex
// ✅ FIX #15: Support difficulty and hasCertificate filters server-side
// ✅ FIX #20: Whitelist sort field
// ════════════════════════════════════════════
export const getAllLearningPaths = asyncHandler(async (req: Request, res: Response) => {
  const { category, difficulty, search, sort, isFeatured, hasCertificate } = req.query;
  const filter: any = { status: 'published' };
  const and: any[] = [];
  const addSnapshotFilter = (snapshotField: string, legacyField: string, value: unknown) => {
    and.push({
      $or: [
        { [`publishedSnapshot.${snapshotField}`]: value },
        { publishedSnapshot: { $exists: false }, [legacyField]: value },
      ],
    });
  };

  const categoryId = cleanId(category);
  if (categoryId) {
    // `publishedSnapshot` is a Mixed field, so Mongoose cannot cast a query string
    // at publishedSnapshot.category to ObjectId; match both the BSON id and legacy string form.
    addSnapshotFilter('category', 'category', {
      $in: [new Types.ObjectId(categoryId), categoryId],
    });
  }
  if (difficulty && ['beginner', 'intermediate', 'advanced', 'mixed'].includes(difficulty as string)) {
    addSnapshotFilter('difficulty', 'difficulty', difficulty);
  }
  if (hasCertificate === 'true') addSnapshotFilter('hasCertificate', 'hasCertificate', true);
  if (isFeatured === 'true') addSnapshotFilter('isFeatured', 'isFeatured', true);
  if (search && typeof search === 'string' && search.trim()) {
    const escaped = escapeRegex(search.trim());
    const regex = { $regex: escaped, $options: 'i' };
    and.push({
      $or: [
        { 'publishedSnapshot.title': regex },
        { 'publishedSnapshot.shortDescription': regex },
        { 'publishedSnapshot.subtitle': regex },
        { publishedSnapshot: { $exists: false }, title: regex },
        { publishedSnapshot: { $exists: false }, shortDescription: regex },
        { publishedSnapshot: { $exists: false }, subtitle: regex },
      ],
    });
  }
  if (and.length) filter.$and = and;

  const { page, limit, skip } = safePagination(req.query, 12);
  const [records, total] = await Promise.all([
    LearningPath.find(filter)
      .select('-stages')
      .sort(safeSort(sort))
      .skip(skip)
      .limit(limit)
      .lean(),
    LearningPath.countDocuments(filter),
  ]);

  const categoryIds = [...new Set(records.map((record: any) => {
    const snapshotCategory = record.publishedSnapshot?.category;
    const value = snapshotCategory || record.category;
    return cleanId(value);
  }).filter(Boolean))];
  const categories = categoryIds.length
    ? await Category.find({ _id: { $in: categoryIds } }).select('name slug icon').lean()
    : [];
  const categoryById = new Map(categories.map((item: any) => [item._id.toString(), item]));
  const paths = records.map((record: any) => {
    const snapshot = record.publishedSnapshot || record;
    const id = cleanId(snapshot.category || record.category);
    return {
      ...snapshot,
      _id: record._id,
      status: record.status,
      enrolledStudents: record.enrolledStudents,
      completionRate: record.completionRate,
      averageRating: record.averageRating,
      totalRatings: record.totalRatings,
      publishedAt: record.publishedAt,
      category: id ? categoryById.get(id) || null : null,
      // Discovery pages only need stage metadata, not the full graph payload.
      stages: (snapshot.stages || []).map((stage: any) => ({
        _id: stage._id,
        title: stage.title,
        icon: stage.icon,
        color: stage.color,
        order: stage.order,
      })),
    };
  });
  return ApiResponse.paginated(res, paths, page, limit, total, 'مسیرهای یادگیری دریافت شد');
});

// ════════════════════════════════════════════
// GET /api/v1/learning-paths/stats/overview
// ✅ FIX #2: آمار کلی کاتالوگ بدون فیلتر، برای هیرو صفحه
// ════════════════════════════════════════════
export const getPublicStatsOverview = asyncHandler(async (req: Request, res: Response) => {
  const [agg] = await LearningPath.aggregate([
    { $match: { status: 'published' } },
    {
      $group: {
        _id: null,
        totalPaths: { $sum: 1 },
        totalCourses: { $sum: { $ifNull: ['$publishedSnapshot.totalCourses', '$totalCourses'] } },
        totalDuration: { $sum: { $ifNull: ['$publishedSnapshot.estimatedTotalDuration', '$estimatedTotalDuration'] } },
        certifiedPaths: {
          $sum: { $cond: [{ $ifNull: ['$publishedSnapshot.hasCertificate', '$hasCertificate'] }, 1, 0] },
        },
      },
    },
  ]);

  return ApiResponse.success(
    res,
    {
      totalPaths: agg?.totalPaths || 0,
      totalCourses: agg?.totalCourses || 0,
      totalDuration: agg?.totalDuration || 0,
      certifiedPaths: agg?.certifiedPaths || 0,
    },
    'آمار مسیرهای یادگیری',
  );
});

// ════════════════════════════════════════════
// GET /api/v1/learning-paths/:slug
// ✅ FIX #2: Now uses optionalAuth middleware (see routes file)
// ════════════════════════════════════════════
export const getLearningPathBySlug = asyncHandler(async (req: Request, res: Response) => {
  const path = await LearningPath.findOne({ slug: req.params.slug, status: 'published' })
    .populate('createdBy', 'fullName avatar')
    .lean();
  if (!path) throw ApiError.notFound('مسیر یادگیری یافت نشد');

  let enrollment = null;
  if ((req as any).user?._id) {
    enrollment = await LearningPathEnrollment.findOne({
      user: (req as any).user._id,
      learningPath: path._id,
    }).lean();
  }
  const publishedContent = enrollment
    ? await LearningPathProgressService.publishedContentForEnrollment(path, enrollment)
    : publishedSnapshotOf(path);
  const publicPath = await materializePublicPath(
    path,
    publishedContent,
    enrollment?.learningPathVersion || path.publishedVersion,
  );
  return ApiResponse.success(
    res,
    { ...publicPath, userEnrollment: enrollment },
    'جزئیات مسیر یادگیری دریافت شد',
  );
});

// ════════════════════════════════════════════
// GET /api/v1/learning-paths/admin/all
// ✅ FIX #1: $regex instead of $text
// ════════════════════════════════════════════
export const getAllLearningPathsAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { status, category, difficulty, search, sort } = req.query;

  const filter: any = {};
  if (status) filter.status = status;
  if (category && isValidMongoId(category)) filter.category = category;
  if (difficulty) filter.difficulty = difficulty;

  if (search && typeof search === 'string' && search.trim()) {
    const escaped = escapeRegex(search.trim());
    filter.$or = [
      { title: { $regex: escaped, $options: 'i' } },
      { shortDescription: { $regex: escaped, $options: 'i' } },
      { subtitle: { $regex: escaped, $options: 'i' } },
    ];
  }

  const { page, limit, skip } = safePagination(req.query, 12);

  const [paths, total] = await Promise.all([
    LearningPath.find(filter)
      .populate('category', 'name slug icon')
      .populate('stages.courses.course', 'title slug thumbnail price averageRating totalStudents status')
      .populate('stages.courses.relatedCourses.course', 'title slug thumbnail price averageRating totalStudents status')
      .populate('createdBy', 'fullName avatar')
      .sort(safeSort(sort))
      .skip(skip)
      .limit(limit)
      .lean(),
    LearningPath.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, paths, page, limit, total, 'لیست مسیرهای ادمین دریافت شد');
});

// ════════════════════════════════════════════
// GET /api/v1/learning-paths/admin/:id
// ════════════════════════════════════════════
export const getLearningPathById = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) {
    throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  }

  const path = await LearningPath.findById(req.params.id)
    .populate('category', 'name slug icon')
    .populate({
      path: 'stages.courses.course',
      select:
        'title slug thumbnail price discountPrice isFree averageRating totalStudents totalDuration totalLectures instructor level',
      populate: { path: 'instructor', select: 'fullName avatar' },
    })
    .populate({
      path: 'stages.courses.relatedCourses.course',
      select: 'title slug thumbnail price discountPrice isFree averageRating totalStudents totalDuration totalLectures instructor level status',
      populate: { path: 'instructor', select: 'fullName avatar' },
    })
    .populate('createdBy', 'fullName avatar');

  if (!path) throw ApiError.notFound('مسیر یادگیری یافت نشد');

  return ApiResponse.success(res, path, 'جزئیات مسیر یادگیری دریافت شد');
});

// ════════════════════════════════════════════
// DELETE /api/v1/learning-paths/:id
// ✅ FIX #5: Cascade delete enrollments
// ════════════════════════════════════════════
export const deleteLearningPath = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یادگیری یافت نشد');
  const enrollmentCount = await LearningPathEnrollment.countDocuments({ learningPath: path._id });
  if (enrollmentCount > 0) {
    throw ApiError.conflict('این مسیر سابقه دانشجو دارد؛ برای حفظ پیشرفت، آن را آرشیو کنید نه حذف');
  }
  await LearningPathVersion.deleteMany({ learningPath: path._id });
  await path.deleteOne();
  return ApiResponse.success(res, null, 'مسیر بدون ثبت‌نام با موفقیت حذف شد');
});

// ════════════════════════════════════════════
// PATCH /api/v1/learning-paths/:id/publish
// ════════════════════════════════════════════
export const publishLearningPath = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یادگیری یافت نشد');
  const expectedRevision = Number(req.body?.revision);
  if (Number.isFinite(expectedRevision) && expectedRevision !== path.revision) {
    throw ApiError.conflict('پیش‌نویس در دستگاه دیگری تغییر کرده است؛ آن را تازه‌سازی کنید');
  }

  const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);
  await publishPathDocument(path, (req as any).user._id, req.body?.releaseNotes, Number.isFinite(expectedRevision) ? expectedRevision : undefined);
  if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);
  const populated = await LearningPath.findById(path._id)
    .populate('category', 'name slug icon')
    .populate('stages.courses.course', 'title slug thumbnail status')
    .populate('stages.courses.relatedCourses.course', 'title slug thumbnail status');
  return ApiResponse.success(res, populated || path, 'نسخه معتبر مسیر منتشر شد');
});

// ════════════════════════════════════════════
// PATCH /api/v1/learning-paths/:id/archive
// ════════════════════════════════════════════
export const archiveLearningPath = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  path.status = 'archived';
  path.revision = (path.revision || 0) + 1;
  try {
    await path.save();
  } catch (error: any) {
    if (error?.name === 'VersionError') throw ApiError.conflict('مسیر هم‌زمان تغییر کرده است؛ دوباره بارگذاری و تلاش کنید');
    throw error;
  }
  return ApiResponse.success(res, path, 'مسیر آرشیو شد؛ داده نسخه منتشرشده و پیشرفت دانشجویان حفظ شد');
});

// ════════════════════════════════════════════
// POST /api/v1/learning-paths/:id/duplicate
// ✅ FIX #18: Reset isFeatured and displayOrder on duplicate
// ════════════════════════════════════════════
export const duplicateLearningPath = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  const original = await LearningPath.findById(req.params.id);
  if (!original) throw ApiError.notFound('مسیر یافت نشد');
  const source = original.toObject();
  const duplicate = await LearningPath.create({
    title: `${original.title} (کپی)`,
    subtitle: source.subtitle,
    shortDescription: source.shortDescription,
    description: source.description,
    coverImage: source.coverImage,
    thumbnail: source.thumbnail,
    icon: source.icon,
    stages: sanitizeStages(source.stages || []),
    difficulty: source.difficulty,
    category: source.category,
    tags: source.tags || [],
    targetAudience: source.targetAudience || [],
    requiredKnowledge: source.requiredKnowledge || [],
    learningOutcomes: source.learningOutcomes || [],
    hasCertificate: source.hasCertificate,
    certificateTitle: source.certificateTitle,
    status: 'draft',
    publishedVersion: 0,
    revision: 0,
    publishedSnapshot: undefined,
    enrolledStudents: 0,
    completionRate: 0,
    averageRating: 0,
    totalRatings: 0,
    isFeatured: false,
    displayOrder: 0,
    createdBy: (req as any).user._id,
  });
  return ApiResponse.created(res, duplicate, 'مسیر به‌عنوان پیش‌نویس مستقل کپی شد');
});

export const validateLearningPathDraft = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  const issues = await validatePath(path, true);
  return ApiResponse.success(res, { valid: issues.length === 0, issues, revision: path.revision || 0 }, 'اعتبارسنجی نقشه راه انجام شد');
});

export const getLearningPathVersions = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  const pathExists = await LearningPath.exists({ _id: req.params.id });
  if (!pathExists) throw ApiError.notFound('مسیر یافت نشد');
  const versions = await LearningPathVersion.find({ learningPath: req.params.id })
    .select('version revision publishedBy publishedAt releaseNotes')
    .populate('publishedBy', 'fullName avatar')
    .sort({ version: -1 })
    .limit(50)
    .lean();
  return ApiResponse.success(res, versions, 'نسخه‌های منتشرشده دریافت شد');
});

export const rollbackLearningPathVersion = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  const versionNumber = Number(req.params.version);
  if (!Number.isInteger(versionNumber) || versionNumber < 1) throw ApiError.badRequest('شماره نسخه نامعتبر است');
  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  const expectedRevision = Number(req.body?.revision);
  if (Number.isFinite(expectedRevision) && expectedRevision !== path.revision) {
    throw ApiError.conflict('پیش‌نویس در دستگاه دیگری تغییر کرده است؛ آن را تازه‌سازی کنید');
  }
  const version = await LearningPathVersion.findOne({ learningPath: path._id, version: versionNumber }).lean();
  if (!version) throw ApiError.notFound('نسخه موردنظر یافت نشد');
  const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);
  const restored = sanitizePathFields(version.snapshot);
  Object.assign(path, restored);
  if (version.snapshot.category == null) path.category = undefined as any;
  path.revision = (path.revision || 0) + 1;
  await publishPathDocument(path, (req as any).user._id, `بازگردانی از نسخه ${versionNumber}`, path.revision);
  if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);
  return ApiResponse.success(res, path, `نسخه ${versionNumber} به‌صورت انتشار جدید بازگردانی شد`);
});

export const startLearningPathNode = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  const nodeKey = String(req.params.nodeKey || '').trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,99}$/.test(nodeKey)) throw ApiError.badRequest('شناسه گره نامعتبر است');
  const result = await LearningPathProgressService.startNode((req as any).user._id, req.params.id, nodeKey);
  return ApiResponse.success(res, result, 'یادگیری این گره آغاز شد');
});

// ════════════════════════════════════════════
// Stages CRUD
// ✅ FIX #6: Whitelist input to prevent Mass Assignment
// ✅ FIX #7: Normalize order after removal
// ✅ FIX #8: Validate stage ID
// ════════════════════════════════════════════
export const addStage = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');

  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);

  const cleanStage = sanitizeStageInput(req.body);
  if (!cleanStage.title) throw ApiError.badRequest('عنوان مرحله الزامی است');

  path.stages.push({
    ...cleanStage,
    order: path.stages.length,
    courses: [],
  } as any);
  await savePathRevision(path);
  if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);
  // 🎯 همگام‌سازی ثبت‌نام‌کننده‌ها با ساختار جدید مراحل
  await syncEnrollmentsAfterStageChange(req.params.id);
  return ApiResponse.created(res, path, 'مرحله اضافه شد');
});

export const updateStage = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  if (!isValidMongoId(req.params.stageId)) throw ApiError.badRequest('شناسه مرحله نامعتبر است');

  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);
  const stage = (path.stages as any).id(req.params.stageId);
  if (!stage) throw ApiError.notFound('مرحله یافت نشد');

  const cleanStage = sanitizeStageInput(req.body);
  Object.keys(cleanStage).forEach((key) => {
    (stage as any)[key] = cleanStage[key];
  });

  await savePathRevision(path);
  if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);
  return ApiResponse.success(res, path, 'مرحله به روز رسانی شد');
});

export const removeStage = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  if (!isValidMongoId(req.params.stageId)) throw ApiError.badRequest('شناسه مرحله نامعتبر است');

  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);

  const before = path.stages.length;
  path.stages = path.stages.filter(
    (s: any) => s._id.toString() !== req.params.stageId,
  ) as any;
  if (path.stages.length === before) throw ApiError.notFound('مرحله یافت نشد');

  // ✅ Normalize order
  path.stages.forEach((s: any, i: number) => (s.order = i));
  await savePathRevision(path);
  if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);
  // 🎯 ایندکس مرحله‌ی جاری کاربران ممکن است نامعتبر شده باشد
  await syncEnrollmentsAfterStageChange(req.params.id);
  return ApiResponse.success(res, path, 'مرحله حذف شد');
});

export const reorderStages = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');

  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);

  const incomingIds: string[] = req.body.stageIds || [];
  const existingIds = path.stages.map((s: any) => s._id.toString());

  // ✅ Validate: incoming list must contain ALL existing IDs (no data loss)
  if (incomingIds.length !== existingIds.length ||
      !existingIds.every((id) => incomingIds.includes(id))) {
    throw ApiError.badRequest('لیست ترتیب باید شامل تمام مراحل موجود باشد');
  }

  const reordered = incomingIds
    .map((id: string, i: number) => {
      const s = (path.stages as any).id(id);
      if (s) s.order = i;
      return s;
    })
    .filter(Boolean);

  path.stages = reordered as any;
  await savePathRevision(path);
  if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);
  await syncEnrollmentsAfterStageChange(req.params.id);
  return ApiResponse.success(res, path, 'ترتیب به روز شد');
});

// ════════════════════════════════════════════
// Courses in Stages
// ✅ FIX #29: Validate course existence
// ✅ FIX #8 (#stage): Validate IDs
// ════════════════════════════════════════════
export const addCourseToStage = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  if (!isValidMongoId(req.params.stageId)) throw ApiError.badRequest('شناسه مرحله نامعتبر است');

  const courseId = req.body.courseId || req.body.course;
  if (!isValidMongoId(courseId)) throw ApiError.badRequest('شناسه دوره نامعتبر است');

  // Only real, published Homayoon courses can be linked to a learning node.
  const courseExists = await Course.exists({ _id: courseId, status: 'published' });
  if (!courseExists) throw ApiError.badRequest('دوره منتشرشده موردنظر یافت نشد');

  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);
  const stage = (path.stages as any).id(req.params.stageId);
  if (!stage) throw ApiError.notFound('مرحله یافت نشد');

  // Filter valid prerequisites
  const prerequisites = Array.isArray(req.body.prerequisites)
    ? req.body.prerequisites.map(textId).filter(Boolean)
    : [];
  const nodeKey = typeof req.body.nodeKey === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,99}$/.test(req.body.nodeKey)
    ? req.body.nodeKey
    : createStableNodeKey();

  stage.courses.push({
    nodeKey,
    nodeType: req.body.nodeType || 'SKILL',
    title: req.body.title?.trim() || req.body.customTitle?.trim() || '',
    course: courseId,
    relatedCourses: [{ course: courseId, order: 0, isRequired: true }],
    order: stage.courses.length,
    isRequired: req.body.isRequired !== false,
    prerequisites,
    optionalPrerequisites: [],
    estimatedDuration: Number(req.body.estimatedDuration) || 0,
    position: req.body.position || { x: 150 + stage.order * 330, y: 120 + stage.courses.length * 150 },
    customTitle: req.body.customTitle?.trim() || undefined,
    customDescription: req.body.customDescription?.trim() || undefined,
  });

  await savePathRevision(path);
  if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);
  await syncEnrollmentsAfterStageChange(req.params.id);
  return ApiResponse.created(res, path, 'دوره اضافه شد');
});

export const removeCourseFromStage = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  if (!isValidMongoId(req.params.stageId)) throw ApiError.badRequest('شناسه مرحله نامعتبر است');
  if (!isValidMongoId(req.params.courseNodeId)) throw ApiError.badRequest('شناسه دوره نامعتبر است');

  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);
  const stage = (path.stages as any).id(req.params.stageId);
  if (!stage) throw ApiError.notFound('مرحله یافت نشد');

  const courseIndex = stage.courses.findIndex(
    (cn: any) => cn._id.toString() === req.params.courseNodeId,
  );
  if (courseIndex === -1) throw ApiError.notFound('دوره در مرحله یافت نشد');

  const removedNode = stage.courses[courseIndex];
  const removedNodeKey = nodeKeyOf(removedNode);
  const removedCourseIds = courseIdsForNode(removedNode);
  const removedReferences = new Set([removedNodeKey, cleanId(removedNode._id), ...removedCourseIds].filter(Boolean));

  stage.courses.splice(courseIndex, 1);
  stage.courses.forEach((node: any, index: number) => (node.order = index));

  let prereqCleanups = 0;
  for (const currentStage of path.stages as any[]) {
    for (const node of currentStage.courses || []) {
      for (const field of ['prerequisites', 'optionalPrerequisites']) {
        const references = Array.isArray(node[field]) ? node[field] : [];
        const next = references.filter((reference: any) => !removedReferences.has(String(reference)));
        if (next.length !== references.length) prereqCleanups++;
        node[field] = next;
      }
    }
  }

  await savePathRevision(path);
  if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);
  // 🎯 حذف یک دوره، نسبت دوره‌های اجباری را تغییر می‌دهد
  await syncEnrollmentsAfterStageChange(req.params.id);

  return ApiResponse.success(
    res,
    { path, removedNodeKey, removedCourseIds, prereqCleanups },
    prereqCleanups > 0
      ? `دوره حذف شد و از ${prereqCleanups} پیش‌نیاز پاک شد`
      : 'دوره حذف شد',
  );
});

export const reorderCoursesInStage = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  if (!isValidMongoId(req.params.stageId)) throw ApiError.badRequest('شناسه مرحله نامعتبر است');

  const path = await LearningPath.findById(req.params.id);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);
  const stage = (path.stages as any).id(req.params.stageId);
  if (!stage) throw ApiError.notFound('مرحله یافت نشد');

  const incomingIds: string[] = req.body.courseNodeIds || [];
  const existingIds = stage.courses.map((c: any) => c._id.toString());

  // ✅ Prevent data loss: list must be complete
  if (incomingIds.length !== existingIds.length ||
      !existingIds.every((id: string) => incomingIds.includes(id))) {
    throw ApiError.badRequest('لیست ترتیب باید شامل تمام دوره‌های موجود باشد');
  }

  const reordered = incomingIds
    .map((id: string, i: number) => {
      const cn = stage.courses.find((c: any) => c._id.toString() === id);
      if (cn) cn.order = i;
      return cn;
    })
    .filter(Boolean);

  stage.courses = reordered;
  await savePathRevision(path);
  if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);
  await syncEnrollmentsAfterStageChange(req.params.id);
  return ApiResponse.success(res, path, 'ترتیب دوره‌ها به روز شد');
});

// ════════════════════════════════════════════
// GET /api/v1/learning-paths/available-courses
// ════════════════════════════════════════════
export const getAvailableCourses = asyncHandler(async (req: Request, res: Response) => {
  const { search, category } = req.query;
  const filter: any = { status: 'published' };
  if (search && typeof search === 'string' && search.trim()) {
    const escaped = escapeRegex(search.trim());
    filter.$or = [
      { title: { $regex: escaped, $options: 'i' } },
      { shortDescription: { $regex: escaped, $options: 'i' } },
    ];
  }
  if (category && isValidMongoId(category)) filter.category = category;

  const { page, limit, skip } = safePagination(req.query, 20);

  const [courses, total] = await Promise.all([
    Course.find(filter)
      .select(
        'title slug thumbnail price discountPrice isFree averageRating totalStudents totalDuration totalLectures level category instructor',
      )
      .populate('instructor', 'fullName avatar')
      .populate('category', 'name slug')
      .skip(skip)
      .limit(limit)
      .lean(),
    Course.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, courses, page, limit, total, 'دوره‌ها دریافت شد');
});

// ════════════════════════════════════════════
// Enrollment & Progress
// ✅ FIX #5: Increment enrolledStudents
// ✅ FIX #8-alt: Check path is published before enrollment
// ✅ Multi-tenancy support
// ════════════════════════════════════════════
export const enrollInLearningPath = asyncHandler(async (req: Request, res: Response) => {
  const userId = (req as any).user._id;
  const pathId = req.params.id;

  if (!isValidMongoId(pathId)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');

  const path = await LearningPath.findById(pathId);
  if (!path) throw ApiError.notFound('مسیر یافت نشد');

  if (path.status !== 'published') {
    throw ApiError.badRequest('امکان ثبت‌نام در این مسیر وجود ندارد');
  }

  const existing = await LearningPathEnrollment.findOne({ user: userId, learningPath: pathId });
  if (existing) throw ApiError.badRequest('قبلا ثبت‌نام شده است');

  const enrollmentData: any = {
    user: userId,
    learningPath: pathId,
    ...(path.publishedVersion ? { learningPathVersion: path.publishedVersion } : {}),
  };
  if (process.env.MULTI_TENANT_ENABLED === 'true') {
    enrollmentData.tenant = (req as any).tenant?._id;
  }

  const enrollment = await LearningPathEnrollment.create(enrollmentData);

  // ✅ Increment counter
  await LearningPath.findByIdAndUpdate(pathId, { $inc: { enrolledStudents: 1 } });

  return ApiResponse.created(res, enrollment, 'ثبت‌نام انجام شد');
});

// ✅ FIX #3: فیلدهای کافی populate می‌شوند (نه کل سند مسیر) تا پاسخ سبک بماند.
//    status هم برگردانده می‌شود تا فرانت بتواند مسیرهای آرشیو را نشان‌دار کند.
export const getMyLearningPaths = asyncHandler(async (req: Request, res: Response) => {
  const enrollments = await LearningPathEnrollment.find({ user: (req as any).user._id })
    .populate({
      path: 'learningPath',
      select: 'title slug icon coverImage thumbnail status difficulty stages.title stages.icon stages.color stages.order totalCourses estimatedTotalDuration hasCertificate publishedVersion publishedSnapshot',
    })
    .sort('-lastAccessedAt')
    .lean();

  const validEnrollments = enrollments.filter((enrollment: any) => enrollment.learningPath?._id);
  const pinnedVersionQueries = validEnrollments.flatMap((enrollment: any) => {
    const path = enrollment.learningPath;
    const version = Number(enrollment.learningPathVersion);
    const latest = Number(path.publishedVersion) || 1;
    return version && version !== latest ? [{ learningPath: path._id, version }] : [];
  });
  const pinnedVersions = pinnedVersionQueries.length
    ? await LearningPathVersion.find({ $or: pinnedVersionQueries }).select('learningPath version snapshot').lean()
    : [];
  const pinnedSnapshots = new Map(pinnedVersions.map((version: any) => [
    `${version.learningPath.toString()}:${version.version}`,
    version.snapshot,
  ]));

  // Students see their enrolled immutable publication, never an admin draft or a later unaccepted release.
  const cleaned = validEnrollments.map((enrollment: any) => {
    const path = enrollment.learningPath;
    const version = Number(enrollment.learningPathVersion);
    const latest = Number(path.publishedVersion) || 1;
    const versionKey = version ? `${path._id.toString()}:${version}` : '';
    const pinnedSnapshot = version && version !== latest ? pinnedSnapshots.get(versionKey) : undefined;
    const versionUnavailable = !!version && version !== latest && !pinnedSnapshot;
    const snapshot = versionUnavailable ? null : pinnedSnapshot || path.publishedSnapshot || path;
    const stages = Array.isArray(snapshot?.stages) ? snapshot.stages : [];
    return {
      ...enrollment,
      learningPath: {
        _id: path._id,
        title: snapshot?.title || path.title,
        slug: snapshot?.slug || path.slug,
        icon: snapshot?.icon || path.icon,
        coverImage: snapshot?.coverImage || path.coverImage,
        thumbnail: snapshot?.thumbnail || path.thumbnail,
        difficulty: snapshot?.difficulty || path.difficulty,
        status: path.status,
        publishedVersion: version || path.publishedVersion || 1,
        versionUnavailable,
        stages: stages.map((stage: any) => ({
          _id: stage._id,
          title: stage.title,
          icon: stage.icon,
          color: stage.color,
          order: stage.order,
        })),
        totalCourses: snapshot?.totalCourses ?? path.totalCourses ?? 0,
        estimatedTotalDuration: snapshot?.estimatedTotalDuration ?? path.estimatedTotalDuration ?? 0,
        hasCertificate: snapshot?.hasCertificate ?? path.hasCertificate ?? false,
      },
    };
  });

  return ApiResponse.success(res, cleaned, 'مسیرهای شما دریافت شد');
});

export const getLearningPathProgress = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');
  const path = await LearningPath.findById(req.params.id).lean();
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  const enrollment = await LearningPathEnrollment.findOne({
    user: (req as any).user._id,
    learningPath: req.params.id,
  });
  if (!enrollment) {
    return ApiResponse.success(res, { enrollment: null, progress: 0, nodes: [], availableNodeKeys: [] }, 'پیشرفت دریافت شد');
  }
  const result = await LearningPathProgressService.recalculateProgress(enrollment._id, path);
  return ApiResponse.success(
    res,
    {
      enrollment: result?.enrollment,
      progress: result?.calculated.progress ?? 0,
      nodes: result?.calculated.nodes ?? [],
      availableNodeKeys: result?.calculated.availableNodeKeys ?? [],
      inProgressNodeKeys: result?.calculated.inProgressNodeKeys ?? [],
      completedNodeKeys: result?.calculated.completedNodeKeys ?? [],
      totalRequiredNodes: result?.calculated.totalRequiredNodes ?? 0,
      completedRequiredNodes: result?.calculated.completedRequiredNodes ?? 0,
    },
    'پیشرفت دریافت شد',
  );
});

// ✅ FIX #3: Real progress update
export const updateLearningPathProgress = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');

  const { courseId } = req.body;
  if (!isValidMongoId(courseId)) throw ApiError.badRequest('شناسه دوره نامعتبر است');

  const userId = (req as any).user._id;

  // ⚠️ FIX CRITICAL: پیش از این، endpoint مربوط به یک مسیر بود ولی سرویس همه‌ی
  // ثبت‌نام‌های کاربر را تغییر می‌داد. حالا فقط همین مسیر هدف قرار می‌گیرد.
  const enrollment = await LearningPathEnrollment.findOne({
    user: userId,
    learningPath: req.params.id,
  });
  if (!enrollment) throw ApiError.notFound('ثبت‌نام شما در این مسیر یافت نشد');

  // The platform's course enrollment is the only source of truth for completion.
  const courseEnrollment = await Enrollment.findOne({
    student: userId,
    course: courseId,
    isCompleted: true,
    isRefunded: false,
  }).select('_id');
  if (!courseEnrollment) throw ApiError.forbidden('این دوره در سامانه هنوز تکمیل نشده است');

  const learningPath = await LearningPath.findById(req.params.id).lean();
  if (!learningPath) throw ApiError.notFound('مسیر یافت نشد');
  const publishedContent = await LearningPathProgressService.publishedContentForEnrollment(learningPath, enrollment);
  const belongsToPath = flattenRoadmapNodes(publishedContent.stages || [])
    .some((node) => courseIdsForNode(node).includes(courseId.toString()));
  if (!belongsToPath) throw ApiError.badRequest('این دوره بخشی از نسخه منتشرشده همین مسیر نیست');

  await LearningPathProgressService.onCourseCompleted(userId, courseId);
  const updated = await LearningPathProgressService.recalculateProgress(enrollment._id, learningPath);
  return ApiResponse.success(
    res,
    { progress: updated?.calculated.progress ?? 0, enrollment: updated?.enrollment, nodes: updated?.calculated.nodes ?? [] },
    'پیشرفت بر اساس دوره‌های تکمیل‌شده همگام‌سازی شد',
  );
});

// ✅ FIX #6: Real stats
export const getLearningPathStats = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');

  const [totalEnrollments, activeEnrollments, completedEnrollments, avgProgressAgg] =
    await Promise.all([
      LearningPathEnrollment.countDocuments({ learningPath: req.params.id }),
      LearningPathEnrollment.countDocuments({ learningPath: req.params.id, status: 'active' }),
      LearningPathEnrollment.countDocuments({ learningPath: req.params.id, status: 'completed' }),
      LearningPathEnrollment.aggregate([
        { $match: { learningPath: req.params.id } },
        { $group: { _id: null, avg: { $avg: '$progress' } } },
      ]),
    ]);

  return ApiResponse.success(
    res,
    {
      totalEnrollments,
      activeEnrollments,
      completedEnrollments,
      averageProgress: Math.round(avgProgressAgg[0]?.avg || 0),
      completionRate:
        totalEnrollments > 0
          ? Math.round((completedEnrollments / totalEnrollments) * 100)
          : 0,
    },
    'آمار دریافت شد',
  );
});

// ════════════════════════════════════════════
// Cover Upload
// ✅ FIX #10: try/finally for file cleanup
// ════════════════════════════════════════════
export const uploadLearningPathCover = asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) throw ApiError.badRequest('فایلی انتخاب نشده است');
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');

  try {
    const path = await LearningPath.findById(req.params.id);
    if (!path) throw ApiError.notFound('مسیر یافت نشد');
    const pinnedLegacyVersion = await ensureCurrentPublishedSnapshot(path, (req as any).user._id);
    const result = await uploadToCloudinary(req.file.path, 'learning-paths/covers', 'image');
    path.coverImage = result.url;
    path.revision = (path.revision || 0) + 1;
    try {
      await path.save();
    } catch (error: any) {
      if (error?.name === 'VersionError') throw ApiError.conflict('مسیر هم‌زمان تغییر کرده است؛ تصویر را دوباره بارگذاری کنید');
      throw error;
    }
    if (pinnedLegacyVersion) await pinUnversionedEnrollments(path._id, pinnedLegacyVersion);
    return ApiResponse.success(res, { coverImage: result.url }, 'تصویر کاور آپلود شد');
  } finally {
    if (req.file?.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
    }
  }
});

export const uploadLearningPathCoverTemp = asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) throw ApiError.badRequest('فایلی انتخاب نشده است');

  try {
    const result = await uploadToCloudinary(req.file.path, 'learning-paths/covers', 'image');
    return ApiResponse.success(res, { coverImage: result.url, url: result.url }, 'تصویر موقت آپلود شد');
  } finally {
    if (req.file?.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
    }
  }
});

// ✅ FIX #28: preview with populate
export const previewLearningPath = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه نامعتبر');
  const path = await LearningPath.findById(req.params.id)
    .populate('category', 'name slug icon')
    .populate({
      path: 'stages.courses.course',
      select: 'title slug thumbnail averageRating totalStudents totalDuration',
    })
    .lean();
  if (!path) throw ApiError.notFound('مسیر یافت نشد');
  return ApiResponse.success(res, path, 'پیش‌نمایش مسیر');
});

// ════════════════════════════════════════════
// Assignment endpoints
// ════════════════════════════════════════════
export const searchForAssignment = asyncHandler(async (req: Request, res: Response) => {
  const { q } = req.query;
  const filter: any = {};
  if (q && typeof q === 'string' && q.trim()) {
    filter.title = { $regex: escapeRegex(q.trim()), $options: 'i' };
  }

  const paths = await LearningPath.find(filter)
    .select('title icon status stages.title stages.courses')
    .limit(20)
    .lean();

  const result = paths.map((p: any) => ({
    _id: p._id,
    title: p.title,
    icon: p.icon,
    status: p.status,
    stages: (p.stages || []).map((s: any) => ({
      _id: s._id,
      title: s.title,
      coursesCount: s.courses?.length || 0,
    })),
    totalCourses: (p.stages || []).reduce(
      (sum: number, s: any) => sum + (s.courses?.length || 0),
      0,
    ),
  }));

  return ApiResponse.success(res, result, 'مسیرها دریافت شد');
});

export const getDetailsForAssignment = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.id)) throw ApiError.badRequest('شناسه مسیر نامعتبر است');

  const path = await LearningPath.findById(req.params.id)
    .select('title icon status stages')
    .populate({
      path: 'stages.courses.course',
      select: 'title slug thumbnail',
    })
    .lean();

  if (!path) throw ApiError.notFound('مسیر یافت نشد');

  return ApiResponse.success(res, path, 'جزئیات مسیر دریافت شد');
});

// ✅ FIX #17: quickCreate as draft (not auto-published/featured)
export const quickCreate = asyncHandler(async (req: Request, res: Response) => {
  const {
    title,
    subtitle,
    icon,
    difficulty,
    shortDescription,
    description,
    firstStage,
    courseId,
    courseSettings,
  } = req.body;

  if (!isValidMongoId(courseId)) {
    throw ApiError.badRequest('شناسه دوره نامعتبر است');
  }
  const course = await Course.findOne({ _id: courseId, status: 'published' }).select('title');
  if (!course) throw ApiError.badRequest('دوره منتشرشده موردنظر یافت نشد');

  const pathData: any = {
    title: (title || '').trim() || `مسیر ${course.title}`,
    subtitle: subtitle?.trim() || '',
    icon: icon || '📚',
    difficulty: difficulty || 'beginner',
    shortDescription: shortDescription?.trim() || `مسیر یادگیری شامل دوره ${course.title}`,
    description: description?.trim() || `مسیر یادگیری ${course.title}`,
    status: 'draft', // ✅ Draft — admin must publish manually
    isFeatured: false, // ✅ Not featured by default
    createdBy: (req as any).user._id,
    stages: [
      {
        title: (firstStage?.title || 'مرحله اول').trim().slice(0, 100),
        description: (firstStage?.description || '').trim().slice(0, 500),
        icon: firstStage?.icon || '📚',
        color: firstStage?.color || '#a435f0',
        order: 0,
        courses: [
          {
            course: courseId,
            order: 0,
            isRequired: courseSettings?.isRequired !== false,
            prerequisites: [],
            estimatedDuration: Number(courseSettings?.estimatedDuration) || 0,
            customTitle: courseSettings?.customTitle?.trim() || undefined,
            customDescription: courseSettings?.customDescription?.trim() || undefined,
          },
        ],
      },
    ],
  };

  const validCategory = cleanId(req.body.category);
  if (validCategory) pathData.category = validCategory;

  const newPath = await LearningPath.create(pathData);

  const populated = await LearningPath.findById(newPath._id)
    .populate('category', 'name slug icon')
    .populate('stages.courses.course', 'title slug thumbnail')
    .maxTimeMS(10000);

  return ApiResponse.created(res, populated, 'مسیر یادگیری به‌عنوان پیش‌نویس ساخته شد');
});

export const getLearningPathsWithCourse = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidMongoId(req.params.courseId)) {
    throw ApiError.badRequest('شناسه دوره نامعتبر است');
  }

  const paths = await LearningPath.find({
    'stages.courses.course': req.params.courseId,
  })
    .select('title icon status stages.title stages.courses')
    .lean();

  const result = paths.map((p: any) => ({
    _id: p._id,
    title: p.title,
    icon: p.icon,
    status: p.status,
    stage: p.stages.find((s: any) =>
      s.courses?.some((c: any) => c.course?.toString() === req.params.courseId),
    ),
  }));

  return ApiResponse.success(res, result, 'مسیرهای مرتبط با دوره دریافت شد');
});