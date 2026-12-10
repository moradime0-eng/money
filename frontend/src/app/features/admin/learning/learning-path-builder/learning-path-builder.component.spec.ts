import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { of } from 'rxjs';

import { LearningPathBuilderComponent } from './learning-path-builder.component';
import { ApiService } from '../../../../core/services/api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { IStage } from '../../../../services/learning-path.service';

describe('LearningPathBuilderComponent graph authoring', () => {
  let fixture: ComponentFixture<LearningPathBuilderComponent>;
  let component: LearningPathBuilderComponent;
  let api: jasmine.SpyObj<ApiService>;
  let toast: jasmine.SpyObj<ToastService>;
  let router: Router;

  const node = (nodeKey: string) => ({
    nodeKey,
    nodeType: 'SKILL' as const,
    title: `گره ${nodeKey}`,
    course: { _id: `course-${nodeKey}`, title: `دوره ${nodeKey}`, slug: nodeKey },
    relatedCourses: [{ course: { _id: `course-${nodeKey}`, title: `دوره ${nodeKey}`, slug: nodeKey }, order: 0, isRequired: true }],
    order: 0,
    isRequired: true,
    prerequisites: [] as string[],
    optionalPrerequisites: [] as string[],
    estimatedDuration: 600,
    position: { x: 165, y: 130 },
    requiresCourse: true,
    isPublished: true,
  });

  beforeEach(async () => {
    api = jasmine.createSpyObj<ApiService>('ApiService', ['get', 'post', 'put', 'patch', 'delete', 'upload']);
    api.get.and.callFake((url: string) => {
      if (url.endsWith('/validate')) return of({ data: { valid: true, issues: [], revision: 1 } } as any);
      return of({ data: [] } as any);
    });
    api.post.and.callFake((_url: string, body: any) =>
      of({ data: { _id: 'path-1', revision: 0, stages: body?.stages || [] } } as any),
    );
    api.put.and.callFake((_url: string, body: any) =>
      of({ data: { _id: 'path-1', revision: 1, stages: body?.stages || [] } } as any),
    );
    api.patch.and.returnValue(of({ data: { _id: 'path-1', revision: 2, status: 'published' } } as any));
    api.delete.and.returnValue(of({ data: null } as any));
    api.upload.and.returnValue(of({ data: {} } as any));

    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);

    await TestBed.configureTestingModule({
      imports: [LearningPathBuilderComponent, RouterTestingModule.withRoutes([]), NoopAnimationsModule],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: ToastService, useValue: toast },
        { provide: ActivatedRoute, useValue: { snapshot: { params: {} } } },
      ],
    }).overrideComponent(LearningPathBuilderComponent, { set: { template: '' } }).compileComponents();

    fixture = TestBed.createComponent(LearningPathBuilderComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('creates a prerequisite connection, prevents cycles, and removes references with a deleted node', () => {
    const stage: IStage = {
      _id: 'stage-1', title: 'مرحله اول', description: '', icon: '📚', color: '#123456', order: 0,
      courses: [node('alpha'), node('beta')],
    };
    component.stages.set([stage]);

    component.addGraphConnection('alpha', 'beta', false);
    expect(component.stages()[0].courses[1].prerequisites).toEqual(['alpha']);

    component.addGraphConnection('beta', 'alpha', true);
    expect(component.stages()[0].courses[0].optionalPrerequisites).toEqual([]);
    expect(toast.error).toHaveBeenCalled();

    component.selectedNodeKey.set('alpha');
    component.selectedNodeKeys.set(new Set(['alpha']));
    component.deleteSelectedGraphNodes();
    expect(component.stages()[0].courses.map((item) => item.nodeKey)).toEqual(['beta']);
    expect(component.stages()[0].courses[0].prerequisites).toEqual([]);
  });

  it('supports keyboard node selection and does not delete a node after it is shift-deselected', () => {
    component.stages.set([{
      _id: 'stage-1', title: 'مرحله اول', description: '', icon: '📚', color: '#123456', order: 0,
      courses: [node('alpha'), node('beta')],
    }]);

    component.onGraphNodeKeydown(new KeyboardEvent('keydown', { key: 'Enter' }), 'alpha');
    expect(component.selectedNodeKey()).toBe('alpha');

    component.onGraphNodeClick(new MouseEvent('click', { shiftKey: true }), 'alpha');
    expect(component.selectedNodeKeys().size).toBe(0);
    expect(component.selectedNodeKey()).toBeNull();
    component.deleteSelectedGraphNodes();
    expect(component.stages()[0].courses.map((item) => item.nodeKey)).toEqual(['alpha', 'beta']);
  });

  it('opens the selected node editor in an RTL dialog', () => {
    component.stages.set([{
      _id: 'stage-1', title: 'مرحله اول', description: '', icon: '📚', color: '#123456', order: 0,
      courses: [node('alpha')],
    }]);
    component.selectedNodeKey.set('alpha');

    const dialog = (component as any).dialog as MatDialog;
    const templateRef = {} as any;
    (component as any).graphNodeEditorDialog = templateRef;
    spyOn(dialog, 'open').and.returnValue({} as any);

    component.openSelectedNodeEditor();

    expect(dialog.open).toHaveBeenCalledWith(templateRef, jasmine.objectContaining({
      direction: 'rtl',
      panelClass: 'learning-path-node-dialog',
    }));
  });

  it('keeps the detailed stage list collapsed until the admin asks for it', () => {
    component.stages.set([{
      _id: 'stage-1', title: 'مرحله اول', description: '', icon: '📚', color: '#123456', order: 0,
      courses: [node('alpha')],
    }]);

    expect(component.showStageList()).toBeFalse();
    component.showStageList.set(true);
    expect(component.showStageList()).toBeTrue();
  });

  it('saves a draft before leaving when local changes are still dirty', () => {
    component.titleControl.setValue('پیش‌نویس ذخیره‌شونده', { emitEvent: false });
    component.saveState.set('dirty');

    let mayLeave = false;
    (component.canDeactivate() as any).subscribe((allowed: boolean) => mayLeave = allowed);

    expect(api.post).toHaveBeenCalledWith('/learning-paths', jasmine.objectContaining({ title: 'پیش‌نویس ذخیره‌شونده' }));
    expect(mayLeave).toBeTrue();
    expect(component.saveState()).toBe('saved');
  });

  it('saves a draft with graph metadata and publishes only after validation using the latest revision', fakeAsync(() => {
    component.titleControl.setValue('مسیر آزمایشی');
    component.shortDescriptionControl.setValue('خلاصه مسیر');
    component.descriptionControl.setValue('شرح مسیر');
    component.coverImage.set('/assets/covers/test.svg');
    component.requiredKnowledge.set(['مبانی رایانه']);
    component.stages.set([{
      _id: 'stage-1', title: 'پایه', description: '', icon: '📚', color: '#123456', order: 0,
      courses: [node('alpha')],
    }]);

    component.saveDraft(false).subscribe();
    expect(api.post).toHaveBeenCalledWith('/learning-paths', jasmine.objectContaining({
      title: 'مسیر آزمایشی',
      requiredKnowledge: ['مبانی رایانه'],
    }));
    expect(component.revision()).toBe(0);
    expect(component.isEditMode()).toBeTrue();

    component.publishPath();
    expect(api.put).toHaveBeenCalledWith('/learning-paths/path-1', jasmine.objectContaining({ revision: 0 }));
    expect(api.get).toHaveBeenCalledWith('/learning-paths/path-1/validate');
    expect(api.patch).toHaveBeenCalledWith('/learning-paths/path-1/publish', { revision: 1 });
    expect(component.status()).toBe('published');
    const autoSaveTimer = (component as any).autoSaveTimer as ReturnType<typeof setTimeout> | null;
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    (component as any).autoSaveTimer = null;
    tick(1000);
  }));
});
