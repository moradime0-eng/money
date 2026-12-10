import { Types } from 'mongoose';
import LearningPath from '../models/LearningPath';
import LearningPathEnrollment from '../models/LearningPathEnrollment';
import LearningPathVersion from '../models/LearningPathVersion';
import CourseEnrollment from '../models/Enrollment';
import Certificate from '../models/Certificate';
import User from '../models/User';
import { ApiError } from '../utils/ApiError';
import { generateCertificateNumber, generateCertificateHash } from '../utils/certificateGenerator';
import {
  calculateRoadmapProgress,
  courseIdsForNode,
  flattenRoadmapNodes,
  nodeKeyOf,
} from './learningPathGraph.service';

/**
 * Roadmap progress is a projection of the platform's existing course
 * Enrollment.isCompleted records. LearningPathEnrollment.completedCourses and
 * nodeProgress are caches for fast display, never an alternate completion source.
 */
export class LearningPathProgressService {
  static publishedContent(path: any): any {
    return path?.publishedSnapshot || path;
  }

  /** Keep an enrollment on the immutable publication it accepted, even after a newer release. */
  static async publishedContentForEnrollment(path: any, enrollment: any): Promise<any> {
    const current = this.publishedContent(path);
    const versionNumber = Number(enrollment?.learningPathVersion);
    const latestVersion = Number(path?.publishedVersion) || 1;
    if (!versionNumber || versionNumber === latestVersion) return current;
    const record = await LearningPathVersion.findOne({
      learningPath: path._id,
      version: versionNumber,
    }).select('snapshot').lean();
    if (!record?.snapshot) {
      throw ApiError.conflict(`نسخه ${versionNumber} این مسیر در تاریخچه موجود نیست؛ برای جلوگیری از نمایش نسخه نادرست، با پشتیبانی تماس بگیرید`);
    }
    return record.snapshot;
  }

  static async onCourseCompleted(
    userId: string | Types.ObjectId,
    courseId: string | Types.ObjectId,
  ): Promise<void> {
    const sourceEnrollment = await CourseEnrollment.findOne({
      student: userId,
      course: courseId,
      isCompleted: true,
      isRefunded: false,
    }).select('_id');
    if (!sourceEnrollment) return;

    const pathEnrollments = await LearningPathEnrollment.find({
      user: userId,
      status: { $in: ['active', 'paused', 'completed'] },
    }).select('_id learningPath');
    if (!pathEnrollments.length) return;

    const paths = await LearningPath.find({
      _id: { $in: pathEnrollments.map((enrollment) => enrollment.learningPath) },
    }).lean();
    const pathsById = new Map(paths.map((path: any) => [path._id.toString(), path]));

    // Resolve all older pinned snapshots in one batch and recalculate only paths
    // which actually contain the course that just completed.
    const requestedVersions = new Map<string, { learningPath: unknown; version: number }>();
    for (const enrollment of pathEnrollments) {
      const path: any = pathsById.get(enrollment.learningPath.toString());
      if (!path) continue;
      const version = Number(enrollment.learningPathVersion);
      const latest = Number(path.publishedVersion) || 1;
      if (version && version !== latest) {
        requestedVersions.set(`${path._id.toString()}:${version}`, { learningPath: path._id, version });
      }
    }
    const pinnedVersions = requestedVersions.size
      ? await LearningPathVersion.find({ $or: [...requestedVersions.values()] })
          .select('learningPath version snapshot')
          .lean()
      : [];
    const snapshotsByVersion = new Map(pinnedVersions.map((record: any) => [
      `${record.learningPath.toString()}:${record.version}`,
      record.snapshot,
    ]));

    const completedCourseId = courseId.toString();
    const affected: Array<{ enrollment: any; path: any }> = [];
    const courseIdsToFetch = new Set<string>();
    for (const enrollment of pathEnrollments) {
      const path: any = pathsById.get(enrollment.learningPath.toString());
      if (!path) continue;
      const version = Number(enrollment.learningPathVersion);
      const latest = Number(path.publishedVersion) || 1;
      const snapshot = version && version !== latest
        ? snapshotsByVersion.get(`${path._id.toString()}:${version}`)
        : undefined;
      if (version && version !== latest && !snapshot) {
        console.error(`[LearningPathProgressService] Missing pinned version ${version} for path ${path._id}`);
        continue;
      }
      const content = snapshot || this.publishedContent(path);
      const pathCourseIds = [...new Set(flattenRoadmapNodes(content.stages || []).flatMap(courseIdsForNode))];
      if (!pathCourseIds.includes(completedCourseId)) continue;
      affected.push({ enrollment, path });
      pathCourseIds.forEach((id) => courseIdsToFetch.add(id));
    }
    if (!affected.length || !courseIdsToFetch.size) return;

    const completedCourseRecords = await CourseEnrollment.find({
      student: userId,
      course: { $in: [...courseIdsToFetch] },
      isCompleted: true,
      isRefunded: false,
    })
      .select('course completedAt')
      .lean();

    for (const item of affected) {
      await this.recalculateProgress(item.enrollment._id, item.path, true, completedCourseRecords);
    }
  }

  static async recalculateProgress(
    enrollmentId: string | Types.ObjectId,
    pathOverride?: any,
    recordActivity = false,
    completedCourseRecordsOverride?: any[],
  ): Promise<any | null> {
    const enrollment = await LearningPathEnrollment.findById(enrollmentId);
    if (!enrollment) return null;

    const path = pathOverride || (await LearningPath.findById(enrollment.learningPath).lean());
    if (!path) return null;
    const content = await this.publishedContentForEnrollment(path, enrollment);
    const stages = Array.isArray(content.stages) ? content.stages : [];
    const courseIds = [...new Set(flattenRoadmapNodes(stages).flatMap(courseIdsForNode))];
    const courseIdSet = new Set(courseIds);
    const courseEnrollments = completedCourseRecordsOverride
      ? completedCourseRecordsOverride.filter((record: any) => courseIdSet.has(record.course.toString()))
      : courseIds.length
        ? await CourseEnrollment.find({
            student: enrollment.user,
            course: { $in: courseIds },
            isCompleted: true,
            isRefunded: false,
          })
            .select('course completedAt')
            .lean()
        : [];
    const completedCourseIds = new Set(courseEnrollments.map((record: any) => record.course.toString()));
    const completedAtByCourse = new Map<string, Date>(
      courseEnrollments.map((record: any) => [
        record.course.toString(),
        record.completedAt || new Date(),
      ] as [string, Date]),
    );

    const calculated = calculateRoadmapProgress(
      stages,
      completedCourseIds,
      (enrollment.nodeProgress || []).map((state: any) => ({
        nodeKey: state.nodeKey,
        status: state.status,
        startedAt: state.startedAt,
        completedAt: state.completedAt,
        lastAccessedAt: state.lastAccessedAt,
      })),
    );

    const previousStates = new Map((enrollment.nodeProgress || []).map((state: any) => [state.nodeKey, state]));
    const activeKeys = new Set(calculated.nodes.map((state) => state.nodeKey));
    const currentStates = calculated.nodes.map((state) => {
      const previous: any = previousStates.get(state.nodeKey);
      return {
        nodeKey: state.nodeKey,
        status: state.status,
        ...(state.startedAt ? { startedAt: state.startedAt } : {}),
        ...(state.status === 'COMPLETED'
          ? { completedAt: previous?.completedAt || this.completionDateForNode(stages, state.nodeKey, completedAtByCourse) }
          : {}),
        ...(state.lastAccessedAt ? { lastAccessedAt: state.lastAccessedAt } : {}),
      };
    });

    // Removed roadmap nodes are retained in the enrollment for audit/progress continuity,
    // but are excluded from the currently published graph and its completion percentage.
    const historicalStates = (enrollment.nodeProgress || [])
      .filter((state: any) => !activeKeys.has(state.nodeKey))
      .map((state: any) => state.toObject?.() || state);
    enrollment.nodeProgress = [...historicalStates, ...currentStates] as any;

    enrollment.completedCourses = courseEnrollments.map((record: any) => ({
      course: record.course,
      completedAt: record.completedAt || new Date(),
    })) as any;
    enrollment.progress = calculated.progress;
    enrollment.currentStageIndex = calculated.currentStageIndex;
    if (!enrollment.learningPathVersion && path.publishedVersion) enrollment.learningPathVersion = path.publishedVersion;
    if (recordActivity) enrollment.lastAccessedAt = new Date();

    if (calculated.totalRequiredNodes > 0 && calculated.progress === 100) {
      if (enrollment.status !== 'completed') enrollment.completedAt = new Date();
      enrollment.status = 'completed';
      enrollment.completedAt = enrollment.completedAt || new Date();
    } else if (enrollment.status === 'completed') {
      // A published roadmap update or a course refund can legitimately reopen a goal.
      enrollment.status = 'active';
      enrollment.completedAt = undefined;
      enrollment.certificateIssued = false;
      enrollment.certificate = undefined;
    }

    await enrollment.save();
    if (enrollment.status === 'completed' && (enrollment.progress ?? 0) >= 100) {
      await this.issueCertificateIfEligible(enrollment._id, content);
    }
    return { enrollment, calculated };
  }

  static completionDateForNode(
    stages: any[],
    nodeKey: string,
    completedAtByCourse: Map<string, Date>,
  ): Date {
    const node = flattenRoadmapNodes(stages).find((candidate) => nodeKeyOf(candidate) === nodeKey);
    const requiredIds = node ? this.requiredCourseIdsForNode(node) : [];
    const dates = requiredIds.map((id) => completedAtByCourse.get(id)).filter((date): date is Date => !!date);
    return dates.length ? new Date(Math.max(...dates.map((date) => date.getTime()))) : new Date();
  }

  private static requiredCourseIdsForNode(node: any): string[] {
    const links = node.relatedCourses || [];
    const required: string[] = links
      .filter((link: any) => link.isRequired !== false)
      .map((link: any) => link.course?._id?.toString?.() || link.course?.toString?.())
      .filter((id: unknown): id is string => typeof id === 'string' && !!id);
    const primary = node.course?._id?.toString?.() || node.course?.toString?.();
    if (primary && !links.some((link: any) => (link.course?._id?.toString?.() || link.course?.toString?.()) === primary)) {
      required.push(primary);
    }
    return [...new Set(required)];
  }

  static async startNode(
    userId: string | Types.ObjectId,
    pathId: string | Types.ObjectId,
    nodeKey: string,
  ): Promise<any> {
    const path = await LearningPath.findOne({ _id: pathId, status: 'published' }).lean();
    if (!path) throw ApiError.notFound('مسیر منتشرشده یافت نشد');
    const existingEnrollment = await LearningPathEnrollment.findOne({ user: userId, learningPath: pathId }).select('_id');
    if (!existingEnrollment) throw ApiError.forbidden('برای شروع گره، ابتدا باید در مسیر ثبت‌نام کنید');

    const current = await this.recalculateProgress(existingEnrollment._id, path);
    const enrollment = await LearningPathEnrollment.findById(existingEnrollment._id);
    if (!enrollment) throw ApiError.notFound('ثبت‌نام مسیر یافت نشد');
    const state = current?.calculated.nodes.find((item: any) => item.nodeKey === nodeKey);
    if (!state) throw ApiError.notFound('گره موردنظر در نسخه منتشرشده مسیر یافت نشد');
    if (state.status === 'LOCKED') {
      throw ApiError.conflict(`این گره قفل است؛ ابتدا پیش‌نیازهای ${state.prerequisites.join('، ')} را کامل کنید`);
    }
    if (state.status === 'COMPLETED') return state;

    const now = new Date();
    const existing = (enrollment.nodeProgress || []).find((item: any) => item.nodeKey === nodeKey);
    if (existing) {
      existing.status = 'IN_PROGRESS';
      existing.startedAt = existing.startedAt || now;
      existing.lastAccessedAt = now;
    } else {
      enrollment.nodeProgress.push({
        nodeKey,
        status: 'IN_PROGRESS',
        startedAt: now,
        lastAccessedAt: now,
      } as any);
    }
    enrollment.lastAccessedAt = now;
    await enrollment.save();
    return { nodeKey, status: 'IN_PROGRESS', startedAt: existing?.startedAt || now };
  }

  static async issueCertificateIfEligible(
    enrollmentId: string | Types.ObjectId,
    pathOverride?: any,
  ): Promise<any | null> {
    try {
      const enrollment = await LearningPathEnrollment.findById(enrollmentId);
      // A completed enrollment with a certificate reference is already served.
      if (!enrollment || (enrollment.certificateIssued && enrollment.certificate)) return null;
      if (enrollment.status !== 'completed' || (enrollment.progress ?? 0) < 100) return null;

      const path = pathOverride || this.publishedContent(await LearningPath.findById(enrollment.learningPath));
      if (!path || !path.hasCertificate) return null;

      const completedAt = enrollment.completedAt || new Date();
      const certificateNumber = generateCertificateNumber();
      const verificationHash = generateCertificateHash(
        enrollment.user.toString(),
        enrollment.learningPath.toString(),
        completedAt,
      );
      const student = await User.findById(enrollment.user).select('fullName');
      const certData: any = {
        user: enrollment.user,
        learningPath: enrollment.learningPath,
        learningPathEnrollment: enrollment._id,
        type: 'learning-path',
        certificateNumber,
        verificationHash,
        studentName: student?.fullName || 'دانشجو',
        courseName: path.certificateTitle || path.title,
        instructorName: 'پلتفرم همایون',
        completedAt,
        issuedAt: new Date(),
        totalHours: Math.max(1, Math.round((path.estimatedTotalDuration || 0) / 3600)),
        isRevoked: false,
      };
      if (process.env.MULTI_TENANT_ENABLED === 'true' && enrollment.tenant) certData.tenant = enrollment.tenant;

      const certificate = await Certificate.create(certData);
      enrollment.certificateIssued = true;
      enrollment.certificate = certificate._id;
      await enrollment.save();
      return certificate;
    } catch (error: any) {
      if (error?.code !== 11000) console.error('❌ [LearningPathProgressService] issueCertificate:', error.message);
      return null;
    }
  }
}
