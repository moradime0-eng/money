import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { of } from 'rxjs';

import { LearningPathDetailComponent } from './learning-path-detail.component';
import { LearningPathService, ICourseNode, IStage } from '../../../services/learning-path.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';

describe('LearningPathDetailComponent roadmap progress', () => {
  let fixture: ComponentFixture<LearningPathDetailComponent>;
  let component: LearningPathDetailComponent;
  let paths: jasmine.SpyObj<LearningPathService>;
  let toast: jasmine.SpyObj<ToastService>;
  let router: Router;

  const stageGraph = (): IStage[] => {
    const course = (id: string, slug: string) => ({ _id: id, title: `دوره ${slug}`, slug });
    const basics: ICourseNode = {
      nodeKey: 'basics', nodeType: 'FUNDAMENTAL', title: 'مبانی',
      course: course('course-1', 'basics'),
      relatedCourses: [{ course: course('course-1', 'basics'), order: 0, isRequired: true }],
      order: 0, isRequired: true, prerequisites: [], optionalPrerequisites: [], estimatedDuration: 300,
    };
    const project: ICourseNode = {
      nodeKey: 'project', nodeType: 'PROJECT', title: 'پروژه',
      course: course('course-2', 'project'),
      relatedCourses: [{ course: course('course-2', 'project'), order: 0, isRequired: true }],
      order: 1, isRequired: true, prerequisites: ['basics'], optionalPrerequisites: [], estimatedDuration: 600,
    };
    return [{ _id: 'stage-1', title: 'مسیر اصلی', description: '', icon: '📚', color: '#123456', order: 0, courses: [basics, project] }];
  };

  beforeEach(async () => {
    paths = jasmine.createSpyObj<LearningPathService>('LearningPathService', [
      'getAll', 'getBySlug', 'getProgress', 'startNode', 'enroll',
    ]);
    paths.getAll.and.returnValue(of({ data: [] } as any));
    paths.getBySlug.and.returnValue(of({ data: null } as any));
    paths.getProgress.and.returnValue(of({ data: { nodes: [], enrollment: null } } as any));
    paths.startNode.and.returnValue(of({ data: { status: 'IN_PROGRESS' } } as any));
    paths.enroll.and.returnValue(of({ data: {} } as any));

    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);

    await TestBed.configureTestingModule({
      imports: [LearningPathDetailComponent, RouterTestingModule.withRoutes([]), NoopAnimationsModule],
      providers: [
        { provide: LearningPathService, useValue: paths },
        { provide: ToastService, useValue: toast },
        { provide: AuthService, useValue: { isAuthenticated: signal(true) } },
        { provide: ActivatedRoute, useValue: { params: of({}), snapshot: { params: {} } } },
      ],
    }).overrideComponent(LearningPathDetailComponent, { set: { template: '' } }).compileComponents();

    fixture = TestBed.createComponent(LearningPathDetailComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('counts roadmap nodes separately from their linked courses', () => {
    const stages = stageGraph();
    stages[0].courses.push({
      nodeKey: 'practice', nodeType: 'TOPIC', title: 'تمرین مستقل', course: null, relatedCourses: [],
      order: 2, isRequired: false, prerequisites: [], estimatedDuration: 120,
    });
    component.path.set({ _id: 'path-1', stages } as any);

    expect(component.totalLearningNodes()).toBe(3);
    expect(component.linkedCoursesCount()).toBe(2);
  });

  it('selecting a node does not start or complete it', () => {
    component.path.set({ _id: 'path-1', stages: stageGraph() } as any);
    component.enrollment.set({ _id: 'enrollment-1' } as any);
    component.nodeProgress.set(new Map([['basics', { nodeKey: 'basics', status: 'AVAILABLE' }]]));

    component.onRoadmapNodeKeydown(new KeyboardEvent('keydown', { key: 'Enter' }), 'basics');

    expect(component.selectedRoadmapNodeKey()).toBe('basics');
    expect(component.studentNodeStatus('basics')).toBe('AVAILABLE');
    expect(paths.startNode).not.toHaveBeenCalled();
  });

  it('keeps locked nodes blocked until their required prerequisites are complete', () => {
    component.path.set({ _id: 'path-1', stages: stageGraph() } as any);
    component.enrollment.set({ _id: 'enrollment-1' } as any);
    component.nodeProgress.set(new Map([
      ['basics', { nodeKey: 'basics', status: 'AVAILABLE' }],
      ['project', { nodeKey: 'project', status: 'LOCKED' }],
    ]));
    component.selectRoadmapNode(new MouseEvent('click'), 'project');

    component.startSelectedRoadmapNode();

    expect(paths.startNode).not.toHaveBeenCalled();
    expect(component.studentNodeStatus('project')).toBe('LOCKED');
    expect(toast.info).toHaveBeenCalled();
  });

  it('records a start as in-progress and waits for course completion to mark it complete', () => {
    component.path.set({ _id: 'path-1', stages: stageGraph() } as any);
    component.enrollment.set({ _id: 'enrollment-1' } as any);
    component.nodeProgress.set(new Map([['basics', { nodeKey: 'basics', status: 'AVAILABLE' }]]));
    paths.getProgress.and.returnValue(of({
      data: {
        nodes: [{ nodeKey: 'basics', status: 'IN_PROGRESS' }],
        enrollment: { _id: 'enrollment-1', progress: 0, completedCourses: [] },
      },
    } as any));
    component.selectRoadmapNode(new MouseEvent('click'), 'basics');

    component.startSelectedRoadmapNode();

    expect(paths.startNode).toHaveBeenCalledWith('path-1', 'basics');
    expect(component.studentNodeStatus('basics')).toBe('IN_PROGRESS');
    expect(component.studentNodeStatus('basics')).not.toBe('COMPLETED');
    expect(router.navigate).toHaveBeenCalledWith(['/course', 'basics']);
  });
});
