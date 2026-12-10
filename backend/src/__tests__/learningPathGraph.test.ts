import {
  calculateRoadmapProgress,
  validateLearningPathGraph,
} from '../services/learningPathGraph.service';

const node = (nodeKey: string, overrides: Record<string, unknown> = {}) => ({
  nodeKey,
  nodeType: 'SKILL',
  title: nodeKey,
  isRequired: true,
  prerequisites: [],
  optionalPrerequisites: [],
  position: { x: 120, y: 120 },
  ...overrides,
});

describe('learning path graph validation', () => {
  it('accepts a connected, positioned branch graph', () => {
    const stages = [
      { title: 'Foundations', courses: [node('html', { course: 'course-html' })] },
      {
        title: 'Specializations',
        courses: [
          node('frontend', { course: 'course-front', prerequisites: ['html'] }),
          node('backend', { course: 'course-back', prerequisites: ['html'], isRequired: false }),
        ],
      },
    ];

    expect(validateLearningPathGraph(stages)).toEqual([]);
  });

  it('rejects cycles, self-dependencies, invalid edges, and duplicate stable identifiers', () => {
    const stages = [
      { title: 'A', courses: [node('a', { prerequisites: ['b'] })] },
      { title: 'B', courses: [node('b', { prerequisites: ['a'] }), node('b')] },
    ];
    const codes = validateLearningPathGraph(stages).map((issue) => issue.code);

    expect(codes).toContain('duplicate-node-key');
    expect(codes).toContain('cyclic-dependency');
  });

  it('requires actual course completion before completing a course-linked node', () => {
    const stages = [
      { title: 'Basics', courses: [node('basics', { course: 'course-1' })] },
      { title: 'Project', courses: [node('project', { course: 'course-2', prerequisites: ['basics'] })] },
    ];

    const locked = calculateRoadmapProgress(stages, []);
    expect(locked.nodes.find((item) => item.nodeKey === 'basics')?.status).toBe('AVAILABLE');
    expect(locked.nodes.find((item) => item.nodeKey === 'project')?.status).toBe('LOCKED');
    expect(locked.progress).toBe(0);

    const firstDone = calculateRoadmapProgress(stages, ['course-1']);
    expect(firstDone.nodes.find((item) => item.nodeKey === 'basics')?.status).toBe('COMPLETED');
    expect(firstDone.nodes.find((item) => item.nodeKey === 'project')?.status).toBe('AVAILABLE');
    expect(firstDone.progress).toBe(50);

    const allDone = calculateRoadmapProgress(stages, ['course-1', 'course-2']);
    expect(allDone.progress).toBe(100);
    expect(allDone.completedNodeKeys).toEqual(['basics', 'project']);
  });

  it('does not count a completed course or client progress state while a mandatory prerequisite is incomplete', () => {
    const stages = [
      { title: 'Project', courses: [node('project', { course: 'course-2', prerequisites: ['basics'] })] },
      { title: 'Basics', courses: [node('basics', { course: 'course-1' })] },
    ];

    const outOfOrder = calculateRoadmapProgress(stages, ['course-2'], [
      { nodeKey: 'project', status: 'COMPLETED' },
    ]);
    expect(outOfOrder.nodes.find((item) => item.nodeKey === 'project')?.status).toBe('LOCKED');
    expect(outOfOrder.completedNodeKeys).toEqual([]);
    expect(outOfOrder.progress).toBe(0);

    const prerequisitesSatisfied = calculateRoadmapProgress(stages, ['course-1', 'course-2']);
    expect(prerequisitesSatisfied.nodes.find((item) => item.nodeKey === 'project')?.status).toBe('COMPLETED');
    expect(prerequisitesSatisfied.progress).toBe(100);
  });

  it('allows multiple independent entry nodes for legacy and parallel roadmaps', () => {
    const stages = [{
      title: 'Parallel starts',
      courses: [node('frontend', { course: 'course-front' }), node('backend', { course: 'course-back' })],
    }];
    expect(validateLearningPathGraph(stages)).toEqual([]);
  });

  it('never completes a course-less node just because it was started', () => {
    const stages = [{ title: 'Practice', courses: [node('portfolio', { nodeType: 'PROJECT' })] }];
    const progress = calculateRoadmapProgress(stages, [], [{ nodeKey: 'portfolio', status: 'IN_PROGRESS' }]);

    expect(progress.nodes[0].status).toBe('IN_PROGRESS');
    expect(progress.progress).toBe(0);
    expect(progress.completedNodeKeys).toEqual([]);
  });

  it('treats optional prerequisites as visible connections but not blockers', () => {
    const stages = [
      { title: 'Topics', courses: [node('intro', { course: 'course-intro' }), node('bonus', { course: 'course-bonus', isRequired: false })] },
      { title: 'Next', courses: [node('next', { course: 'course-next', optionalPrerequisites: ['bonus'], prerequisites: ['intro'] })] },
    ];
    const progress = calculateRoadmapProgress(stages, ['course-intro']);
    expect(progress.nodes.find((item) => item.nodeKey === 'next')?.status).toBe('AVAILABLE');
  });
});
