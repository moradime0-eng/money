import { Types } from 'mongoose';
import LearningPath from '../models/LearningPath';
import { getAllLearningPaths } from '../controllers/learningPathController';

describe('public learning path catalog filters', () => {
  afterEach(() => jest.restoreAllMocks());

  it('matches category ids in published snapshots stored as ObjectIds or strings', async () => {
    const categoryId = '507f1f77bcf86cd799439011';
    const query = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([]),
    };
    const find = jest.spyOn(LearningPath, 'find').mockReturnValue(query as any);
    jest.spyOn(LearningPath, 'countDocuments').mockResolvedValue(0 as any);

    let responseBody: any;
    let resolveResponse!: () => void;
    let rejectResponse!: (error: unknown) => void;
    const responseReceived = new Promise<void>((resolve, reject) => {
      resolveResponse = resolve;
      rejectResponse = reject;
    });
    const response: any = {
      status: jest.fn().mockImplementation((statusCode: number) => ({
        statusCode,
        json: (body: any) => {
          responseBody = body;
          resolveResponse();
          return body;
        },
      })),
    };
    const next = jest.fn((error?: unknown) => {
      if (error) rejectResponse(error);
    });

    getAllLearningPaths({ query: { category: categoryId } } as any, response, next as any);
    await responseReceived;

    const filter = (find.mock.calls[0] as any)[0];
    const categoryClause = filter.$and.find((clause: any) =>
      clause.$or?.some((condition: any) => 'publishedSnapshot.category' in condition),
    );
    const snapshotValues = categoryClause.$or[0]['publishedSnapshot.category'].$in;
    const legacyValues = categoryClause.$or[1].category.$in;

    expect(snapshotValues[0]).toBeInstanceOf(Types.ObjectId);
    expect(snapshotValues[1]).toBe(categoryId);
    expect(legacyValues[0]).toBeInstanceOf(Types.ObjectId);
    expect(responseBody.success).toBe(true);
  });
});
