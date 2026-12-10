import LearningPath from '../models/LearningPath';
import LearningPathEnrollment from '../models/LearningPathEnrollment';
import LearningPathVersion from '../models/LearningPathVersion';
import CourseEnrollment from '../models/Enrollment';
import { ApiError } from '../utils/ApiError';
import { LearningPathProgressService } from '../services/learningPathProgress.service';

describe('learning path progress service guards', () => {
  afterEach(() => jest.restoreAllMocks());

  it('keeps an enrollment on its immutable published snapshot', async () => {
    const pinnedSnapshot = { title: 'Version one', stages: [] };
    const versionQuery = {
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ snapshot: pinnedSnapshot }),
      }),
    };
    const versionLookup = jest.spyOn(LearningPathVersion, 'findOne').mockReturnValue(versionQuery as any);
    const currentSnapshot = { title: 'Version two', stages: [] };
    const path = { _id: 'path-id', publishedVersion: 2, publishedSnapshot: currentSnapshot };

    await expect(LearningPathProgressService.publishedContentForEnrollment(path, { learningPathVersion: 1 }))
      .resolves.toBe(pinnedSnapshot);
    expect(versionLookup).toHaveBeenCalledWith({ learningPath: 'path-id', version: 1 });
  });

  it('fails closed when a pinned historical snapshot is missing instead of showing the latest release', async () => {
    const versionQuery = {
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
    };
    jest.spyOn(LearningPathVersion, 'findOne').mockReturnValue(versionQuery as any);
    const path = { _id: 'path-id', publishedVersion: 2, publishedSnapshot: { title: 'Version two' } };

    await expect(LearningPathProgressService.publishedContentForEnrollment(path, { learningPathVersion: 1 }))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it('does not start a locked node and scopes lookup to the requesting student enrollment', async () => {
    const userId = 'student-id';
    const pathId = 'path-id';
    const enrollmentId = 'enrollment-id';
    const stages = [
      { title: 'Projects', courses: [{
        nodeKey: 'project', nodeType: 'PROJECT', title: 'Project', course: 'course-2',
        relatedCourses: [{ course: 'course-2', isRequired: true }], isRequired: true,
        prerequisites: ['basics'], optionalPrerequisites: [], position: { x: 400, y: 120 },
      }] },
      { title: 'Basics', courses: [{
        nodeKey: 'basics', nodeType: 'FUNDAMENTAL', title: 'Basics', course: 'course-1',
        relatedCourses: [{ course: 'course-1', isRequired: true }], isRequired: true,
        prerequisites: [], optionalPrerequisites: [], position: { x: 100, y: 120 },
      }] },
    ];
    const path = { _id: pathId, status: 'published', publishedVersion: 1, publishedSnapshot: { stages } };
    const progressRecord: any = {
      _id: enrollmentId,
      user: userId,
      learningPath: pathId,
      learningPathVersion: 1,
      nodeProgress: [],
      completedCourses: [],
      status: 'active',
      save: jest.fn().mockResolvedValue(undefined),
    };
    const pathLookup = jest.spyOn(LearningPath, 'findOne').mockReturnValue({
      lean: jest.fn().mockResolvedValue(path),
    } as any);
    const enrollmentLookup = jest.spyOn(LearningPathEnrollment, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({ _id: enrollmentId }),
    } as any);
    jest.spyOn(LearningPathEnrollment, 'findById').mockResolvedValue(progressRecord);
    jest.spyOn(CourseEnrollment, 'find').mockReturnValue({
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
    } as any);
    jest.spyOn(LearningPathProgressService, 'issueCertificateIfEligible').mockResolvedValue(null);

    await expect(LearningPathProgressService.startNode(userId, pathId, 'project')).rejects.toMatchObject({
      statusCode: 409,
    } satisfies Partial<ApiError>);

    expect(pathLookup).toHaveBeenCalledWith({ _id: pathId, status: 'published' });
    expect(enrollmentLookup).toHaveBeenCalledWith({ user: userId, learningPath: pathId });
    expect(progressRecord.nodeProgress.find((state: any) => state.nodeKey === 'project')?.status).toBe('LOCKED');
    expect(progressRecord.nodeProgress.some((state: any) => state.status === 'IN_PROGRESS')).toBe(false);
  });

  it('forbids starting a node before enrolling in that path', async () => {
    jest.spyOn(LearningPath, 'findOne').mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: 'path-id', status: 'published', publishedVersion: 1, publishedSnapshot: { stages: [] } }),
    } as any);
    jest.spyOn(LearningPathEnrollment, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    } as any);

    await expect(LearningPathProgressService.startNode('other-student', 'path-id', 'node-1')).rejects.toMatchObject({
      statusCode: 403,
    });
  });
});
