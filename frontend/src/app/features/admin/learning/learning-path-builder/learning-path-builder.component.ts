import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
  HostListener,
  TemplateRef,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { MatDialogModule, MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  Subject,
  takeUntil,
  finalize,
  switchMap,
  of,
  Observable,
  tap,
  map,
  catchError,
  startWith,
  firstValueFrom,
  merge,
} from 'rxjs';

import {
  LearningPathService,
  ILearningPath,
  ICourseNode,
  ICourseRef,
  IStage,
  LearningNodeType,
} from '../../../../services/learning-path.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ApiService } from '../../../../core/services/api.service';
import { DurationPipe } from '../../../../shared/pipes/duration.pipe';
import { FaNumPipe } from '../../../../shared/pipes/fa-num.pipe';
import { StageEditorComponent } from '../stage-editor/stage-editor.component';
import { CoursePickerDialogComponent } from '../course-picker-dialog/course-picker-dialog.component';
import { PathPreviewComponent } from '../path-preview/path-preview.component';
import { RichTextEditorComponent } from '../../../../shared/components/rich-text-editor/rich-text-editor.component';
import { MarkdownPipe } from '../../../../shared/pipes/markdown.pipe';

type BuilderStep = 'basics' | 'structure' | 'settings';
type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
type GraphNodeView = {
  node: ICourseNode;
  nodeKey: string;
  stageIndex: number;
  nodeIndex: number;
  position: { x: number; y: number };
};
type GraphEdgeView = {
  fromKey: string;
  toKey: string;
  optional: boolean;
  from: { x: number; y: number };
  to: { x: number; y: number };
};
type CanvasViewBox = { x: number; y: number; width: number; height: number };

@Component({
  selector: 'app-learning-path-builder',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterModule,
    DragDropModule,
    MatDialogModule,
    MatIconModule,
    MatMenuModule,
    DurationPipe,
    FaNumPipe,
    RichTextEditorComponent,
    MarkdownPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './learning-path-builder.component.html',
  styleUrls: ['./learning-path-builder.component.scss'],
})
export class LearningPathBuilderComponent implements OnInit, OnDestroy {
  private lpService = inject(LearningPathService);
  private toast = inject(ToastService);
  private dialog = inject(MatDialog);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ApiService);
  private destroy$ = new Subject<void>();

  readonly isEditMode = signal(false);
  readonly saving = signal(false);
  readonly saveState = signal<SaveState>('idle');
  readonly lastSavedAt = signal<Date | null>(null);
  readonly currentStep = signal<BuilderStep>('basics');
  readonly focusMode = signal(false);
  readonly initialLoading = signal(false);
  readonly uploadingCover = signal(false);

  private savedPathId: string | null = null;
  private editCounter = 0;
  private autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
  readonly revision = signal(0);
  readonly status = signal<'draft' | 'published'>('draft');

  readonly steps = [
    { id: 'basics' as BuilderStep, label: 'اطلاعات پایه', icon: 'info', desc: 'عنوان و مشخصات' },
    { id: 'structure' as BuilderStep, label: 'ساختار مسیر', icon: 'route', desc: 'مراحل و دوره‌ها' },
    { id: 'settings' as BuilderStep, label: 'تنظیمات و انتشار', icon: 'tune', desc: 'جزئیات نهایی' },
  ];

  readonly quickEmojis = ['🛤️', '🎯', '🚀', '📚', '💻', '🎨', '⚡', '🌟', '🔥', '💡'];
  readonly galleryCovers = [
    '/assets/covers/dunes.svg',
    '/assets/covers/topo.svg',
    '/assets/covers/islands.svg',
    '/assets/covers/neon.svg',
    '/assets/covers/papercut.svg',
    '/assets/covers/bauhaus.svg',
  ];

  readonly difficultyMeta: Record<string, { label: string; desc: string; color: string }> = {
    beginner: { label: 'مبتدی', desc: 'بدون نیاز به تجربه قبلی', color: '#4e9f3d' },
    intermediate: { label: 'متوسط', desc: 'نیاز به آشنایی اولیه', color: '#dd9a28' },
    advanced: { label: 'پیشرفته', desc: 'برای افراد با تجربه', color: '#d94f6a' },
    mixed: { label: 'ترکیبی', desc: 'شامل همه سطوح از صفر تا صد', color: '#6c5ce7' },
  };

  // Form Controls
  readonly titleControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });
  readonly subtitleControl = new FormControl('', { nonNullable: true });
  readonly shortDescriptionControl = new FormControl('', { nonNullable: true });
  readonly descriptionControl = new FormControl('', { nonNullable: true });
  readonly iconControl = new FormControl('🛤️', { nonNullable: true });
  readonly difficultyControl = new FormControl<string>('mixed', { nonNullable: true });
  readonly categoryControl = new FormControl('', { nonNullable: true });
  readonly hasCertificateControl = new FormControl(false, { nonNullable: true });
  readonly certificateTitleControl = new FormControl('', { nonNullable: true });
  readonly isFeaturedControl = new FormControl(false, { nonNullable: true });
  readonly coverImage = signal('');

  // ✅ FIX #12: Convert FormControl values to signals for reactive computed
  readonly titleValue = toSignal(
    this.titleControl.valueChanges.pipe(startWith(this.titleControl.value)),
    { initialValue: '' },
  );
  readonly shortDescValue = toSignal(
    this.shortDescriptionControl.valueChanges.pipe(startWith(this.shortDescriptionControl.value)),
    { initialValue: '' },
  );
  readonly descriptionValue = toSignal(
    this.descriptionControl.valueChanges.pipe(startWith(this.descriptionControl.value)),
    { initialValue: '' },
  );

  readonly stages = signal<IStage[]>([]);
  readonly tags = signal<string[]>([]);
  readonly selectedNodeKey = signal<string | null>(null);
  readonly selectedNodeKeys = signal<Set<string>>(new Set());
  readonly connectMode = signal(false);
  readonly optionalConnection = signal(false);
  readonly connectFromKey = signal<string | null>(null);
  readonly graphSearch = new FormControl('', { nonNullable: true });
  readonly showStageList = signal(false);
  @ViewChild('graphNodeEditorDialog') private graphNodeEditorDialog?: TemplateRef<unknown>;
  readonly canvasViewBox = signal<CanvasViewBox>({ x: 0, y: 0, width: 1400, height: 760 });
  readonly dragPreview = signal<{ nodeKey: string; position: { x: number; y: number } } | null>(null);
  readonly versions = signal<any[]>([]);
  readonly showVersionHistory = signal(false);
  readonly newObjectiveControl = new FormControl('', { nonNullable: true });
  readonly newAssignmentControl = new FormControl('', { nonNullable: true });
  readonly newCriteriaControl = new FormControl('', { nonNullable: true });
  readonly newResourceTitleControl = new FormControl('', { nonNullable: true });
  readonly newResourceUrlControl = new FormControl('', { nonNullable: true });

  private panState: { pointerId: number; clientX: number; clientY: number; viewBox: CanvasViewBox } | null = null;
  private nodeDragState: {
    pointerId: number;
    nodeKey: string;
    clientX: number;
    clientY: number;
    position: { x: number; y: number };
  } | null = null;
  private dragMoved = false;
  private readonly nodeWidth = 218;
  private readonly nodeHeight = 84;
  readonly targetAudience = signal<string[]>([]);
  readonly requiredKnowledge = signal<string[]>([]);
  readonly learningOutcomes = signal<string[]>([]);
  readonly expandedStages = signal<Set<string>>(new Set());

  readonly showEmojiPicker = signal(false);
  readonly showCoverGallery = signal(false);
  readonly showMoreMenu = signal(false);
  readonly newTagInput = new FormControl('');
  readonly newAudienceInput = new FormControl('');
  readonly newKnowledgeInput = new FormControl('');
  readonly newOutcomeInput = new FormControl('');

  // Undo/Redo covers the complete graph state (node metadata, edges and positions).
  private history = { past: [] as string[], future: [] as string[] };
  private readonly historyRevision = signal(0);
  readonly canUndo = computed(() => (this.historyRevision(), this.history.past.length > 0));
  readonly canRedo = computed(() => (this.historyRevision(), this.history.future.length > 0));
  readonly graphSearchValue = toSignal(
    this.graphSearch.valueChanges.pipe(startWith(this.graphSearch.value)),
    { initialValue: '' },
  );
  readonly graphNodes = computed<GraphNodeView[]>(() =>
    this.stages().flatMap((stage, stageIndex) =>
      (stage.courses || []).map((node, nodeIndex) => ({
        node,
        nodeKey: this.nodeStableKey(node, stageIndex, nodeIndex),
        stageIndex,
        nodeIndex,
        position: this.nodePosition(node, stageIndex, nodeIndex),
      })),
    ),
  );
  readonly visibleGraphNodes = computed(() => {
    const query = this.graphSearchValue().trim().toLocaleLowerCase();
    if (!query) return this.graphNodes();
    return this.graphNodes().filter((item) =>
      `${this.nodeTitle(item.node)} ${item.node.description || ''}`.toLocaleLowerCase().includes(query),
    );
  });
  readonly selectedGraphNode = computed(
    () => this.graphNodes().find((item) => item.nodeKey === this.selectedNodeKey()) || null,
  );
  readonly graphEdges = computed<GraphEdgeView[]>(() => {
    const nodes = this.graphNodes();
    const result: GraphEdgeView[] = [];
    for (const target of nodes) {
      for (const reference of target.node.prerequisites || []) {
        const source = this.resolveGraphNodeReference(String(reference), nodes);
        if (source && source.nodeKey !== target.nodeKey) {
          result.push({
            fromKey: source.nodeKey,
            toKey: target.nodeKey,
            optional: false,
            from: source.position,
            to: target.position,
          });
        }
      }
      for (const reference of target.node.optionalPrerequisites || []) {
        const source = this.resolveGraphNodeReference(String(reference), nodes);
        if (source && source.nodeKey !== target.nodeKey) {
          result.push({
            fromKey: source.nodeKey,
            toKey: target.nodeKey,
            optional: true,
            from: source.position,
            to: target.position,
          });
        }
      }
    }
    return result;
  });
  readonly canvasViewBoxString = computed(() => {
    const box = this.canvasViewBox();
    return `${box.x} ${box.y} ${box.width} ${box.height}`;
  });
  readonly zoomPercent = computed(() => Math.round((1400 / this.canvasViewBox().width) * 100));

  // Computeds
  readonly totalCoursesCount = computed(() =>
    this.stages().reduce((sum, s) => sum + (s.courses?.length || 0), 0),
  );
  readonly requiredCoursesCount = computed(() =>
    this.stages().reduce((sum, s) => sum + (s.courses?.filter((c) => c.isRequired).length || 0), 0),
  );
  readonly estimatedDuration = computed(() =>
    this.stages().reduce(
      (sum, s) =>
        sum + (s.courses?.reduce((cSum, c) => cSum + (c.estimatedDuration || 0), 0) || 0),
      0,
    ),
  );

  // ✅ FIX #12: publishChecklist now uses signals — properly reactive
  readonly publishChecklist = computed(() => [
    {
      key: 'title',
      label: 'عنوان مسیر',
      passed: (this.titleValue() || '').trim().length > 0,
      step: 'basics' as BuilderStep,
    },
    {
      key: 'shortDesc',
      label: 'خلاصه کوتاه',
      passed: (this.shortDescValue() || '').trim().length > 0,
      step: 'basics' as BuilderStep,
    },
    {
      key: 'description',
      label: 'توضیحات کامل',
      passed: (this.descriptionValue() || '').trim().length > 0,
      step: 'basics' as BuilderStep,
    },
    {
      key: 'cover',
      label: 'تصویر کاور',
      passed: this.coverImage().length > 0,
      step: 'basics' as BuilderStep,
    },
    {
      key: 'stages',
      label: 'حداقل یک مرحله',
      passed: this.stages().length > 0,
      step: 'structure' as BuilderStep,
    },
    {
      key: 'courses',
      label: 'حداقل یک دوره',
      passed: this.totalCoursesCount() > 0,
      step: 'structure' as BuilderStep,
    },
  ]);

  readonly canPublish = computed(() => this.publishChecklist().every((c) => c.passed));
  readonly completionPercent = computed(() =>
    Math.round(
      (this.publishChecklist().filter((c) => c.passed).length /
        this.publishChecklist().length) *
        100,
    ),
  );
  readonly passedCount = computed(() => this.publishChecklist().filter((c) => c.passed).length);

  readonly currentStepIndex = computed(() =>
    this.steps.findIndex((s) => s.id === this.currentStep()),
  );
  readonly isFirstStep = computed(() => this.currentStepIndex() === 0);
  readonly isLastStep = computed(() => this.currentStepIndex() === this.steps.length - 1);

  // ✅ FIX #12: stepValidations reactive too
  readonly stepValidations = computed(() => ({
    basics:
      (this.titleValue() || '').trim().length > 0 &&
      (this.shortDescValue() || '').trim().length > 0,
    structure: this.stages().length > 0 && this.totalCoursesCount() > 0,
    settings: true,
  }));

  readonly categories = signal<any[]>([]);

  ngOnInit(): void {
    const pathId = this.route.snapshot.params['id'];
    if (pathId) {
      this.isEditMode.set(true);
      this.savedPathId = pathId;
      this.loadPath(pathId);
    }
    this.loadCategories();
    this.setupAutoSave();
  }

  private loadCategories(): void {
    this.api.get<any[]>('/categories', { limit: 200 }).subscribe({
      next: (res: any) => this.categories.set(res.data || []),
      error: () => console.error('خطا در بارگذاری دسته‌بندی‌ها'),
    });
  }

  ngOnDestroy(): void {
    if (this.autoSaveTimer) clearTimeout(this.autoSaveTimer);
    this.destroy$.next();
    this.destroy$.complete();
  }

  private setupAutoSave(): void {
    merge(
      this.titleControl.valueChanges,
      this.subtitleControl.valueChanges,
      this.shortDescriptionControl.valueChanges,
      this.descriptionControl.valueChanges,
      this.iconControl.valueChanges,
      this.difficultyControl.valueChanges,
      this.categoryControl.valueChanges,
      this.hasCertificateControl.valueChanges,
      this.certificateTitleControl.valueChanges,
      this.isFeaturedControl.valueChanges,
    )
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (!this.initialLoading()) this.markDirty();
      });
  }

  private markDirty(): void {
    if (this.initialLoading()) return;
    this.editCounter++;
    this.saveState.set('dirty');
    this.triggerAutoSave();
  }

  private triggerAutoSave(): void {
    if (this.autoSaveTimer) clearTimeout(this.autoSaveTimer);
    if (!this.titleControl.value.trim()) return;
    this.autoSaveTimer = setTimeout(() => {
      this.autoSaveTimer = null;
      this.saveDraft(true).subscribe();
    }, 1100);
  }

  private loadPath(id: string): void {
    this.initialLoading.set(true);
    this.lpService.getByIdAdmin(id).subscribe({
      next: (res: any) => {
        const p = res.data;
        if (this.autoSaveTimer) clearTimeout(this.autoSaveTimer);
        this.autoSaveTimer = null;
        this.editCounter = 0;
        this.history = { past: [], future: [] };
        this.historyRevision.set(0);
        this.selectedNodeKey.set(null);
        this.selectedNodeKeys.set(new Set());
        this.showStageList.set(false);
        this.dragPreview.set(null);
        this.titleControl.setValue(p.title || '', { emitEvent: false });
        this.subtitleControl.setValue(p.subtitle || '', { emitEvent: false });
        this.shortDescriptionControl.setValue(p.shortDescription || '', { emitEvent: false });
        this.descriptionControl.setValue(p.description || '', { emitEvent: false });
        this.iconControl.setValue(p.icon || '🛤️', { emitEvent: false });
        this.difficultyControl.setValue(p.difficulty || 'mixed', { emitEvent: false });
        this.categoryControl.setValue(
          typeof p.category === 'object' ? p.category?._id : p.category || '',
          { emitEvent: false },
        );
        this.hasCertificateControl.setValue(p.hasCertificate || false, { emitEvent: false });
        this.certificateTitleControl.setValue(p.certificateTitle || '', { emitEvent: false });
        this.isFeaturedControl.setValue(p.isFeatured || false, { emitEvent: false });
        this.coverImage.set(p.coverImage || '');
        this.stages.set(p.stages || []);
        this.tags.set(p.tags || []);
        this.targetAudience.set(p.targetAudience || []);
        this.requiredKnowledge.set(p.requiredKnowledge || []);
        this.learningOutcomes.set(p.learningOutcomes || []);
        this.revision.set(p.revision || 0);
        this.status.set(p.status || 'draft');

        const expandSet = new Set<string>();
        p.stages?.slice(0, 2).forEach((s: any) => expandSet.add(s._id || s.id));
        this.expandedStages.set(expandSet);

        this.initialLoading.set(false);
      },
      error: () => {
        this.initialLoading.set(false);
        this.router.navigate(['/admin/learning-paths']);
      },
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.saveState() === 'dirty' || this.saving() || this.uploadingCover()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent) {
    const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
    const cmdOrCtrl = isMac ? event.metaKey : event.ctrlKey;
    const target = event.target as HTMLElement;
    const isTyping = target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);

    if (cmdOrCtrl && event.key.toLowerCase() === 's') {
      event.preventDefault();
      this.saveDraft(false).subscribe();
    }
    if (cmdOrCtrl && event.key.toLowerCase() === 'p') {
      event.preventDefault();
      this.openPreview();
    }
    if (!isTyping && cmdOrCtrl && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.shiftKey ? this.redo() : this.undo();
    }
    if (!isTyping && cmdOrCtrl && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      this.redo();
    }
    if (!isTyping && (event.key === 'Delete' || event.key === 'Backspace') &&
      (this.selectedNodeKey() || this.selectedNodeKeys().size)) {
      event.preventDefault();
      this.deleteSelectedGraphNodes();
    }
  }

  private pushHistory(): void {
    const snap = JSON.stringify(this.stages());
    if (this.history.past[this.history.past.length - 1] === snap) return;
    this.history.past.push(snap);
    if (this.history.past.length > 50) this.history.past.shift();
    this.history.future = [];
    this.historyRevision.update((value) => value + 1);
  }

  undo(): void {
    if (!this.canUndo()) {
      this.toast.info('چیزی برای بازگشت نیست');
      return;
    }
    const previous = this.history.past.pop();
    this.history.future.push(JSON.stringify(this.stages()));
    if (previous) this.stages.set(JSON.parse(previous));
    this.historyRevision.update((value) => value + 1);
    this.markDirty();
  }

  redo(): void {
    if (!this.canRedo()) {
      this.toast.info('چیزی برای انجام دوباره نیست');
      return;
    }
    const next = this.history.future.pop();
    this.history.past.push(JSON.stringify(this.stages()));
    if (next) this.stages.set(JSON.parse(next));
    this.historyRevision.update((value) => value + 1);
    this.markDirty();
  }

  private updateStages(newStages: IStage[]): void {
    this.pushHistory();
    const normalized = newStages.map((stage, stageIndex) => ({
      ...stage,
      order: stageIndex,
      courses: (stage.courses || []).map((node, nodeIndex) => ({ ...node, order: nodeIndex })),
    }));
    this.stages.set(normalized);
    this.markDirty();
  }

  private nodeStableKey(node: ICourseNode, stageIndex: number, nodeIndex: number): string {
    return String(node.nodeKey || node._id || node.id || `node_${stageIndex}_${nodeIndex}`);
  }

  private nodePosition(node: ICourseNode, stageIndex: number, nodeIndex: number): { x: number; y: number } {
    const preview = this.dragPreview();
    if (preview && preview.nodeKey === this.nodeStableKey(node, stageIndex, nodeIndex)) return preview.position;
    const position = node.position;
    if (position && Number.isFinite(position.x) && Number.isFinite(position.y) && (position.x > 0 || position.y > 0)) {
      return { x: position.x, y: position.y };
    }
    return { x: 165 + stageIndex * 330, y: 130 + nodeIndex * 150 };
  }

  nodeTitle(node: ICourseNode): string {
    const linked = node.course && typeof node.course === 'object' ? node.course.title : '';
    return String(node.title || node.customTitle || linked || 'گره یادگیری جدید');
  }

  openSelectedNodeEditor(nodeKey?: string): void {
    if (this.connectMode()) return;
    if (nodeKey) {
      this.selectedNodeKey.set(nodeKey);
      this.selectedNodeKeys.set(new Set([nodeKey]));
    }
    if (!this.selectedGraphNode() || !this.graphNodeEditorDialog) return;

    this.dialog.open(this.graphNodeEditorDialog, {
      width: '740px',
      maxWidth: '94vw',
      maxHeight: '90vh',
      panelClass: 'learning-path-node-dialog',
      direction: 'rtl',
      autoFocus: 'first-tabbable',
    });
  }

  textDirection(value: unknown): 'rtl' | 'ltr' {
    const firstLetter = Array.from(String(value || '')).find((character) => /\p{Letter}/u.test(character));
    if (!firstLetter) return 'rtl';
    return /\p{Script=Arabic}/u.test(firstLetter) ? 'rtl' : 'ltr';
  }

  graphNodeTitle(key: string): string {
    const item = this.graphNodes().find((node) => node.nodeKey === key);
    return item ? this.nodeTitle(item.node) : 'گره حذف‌شده';
  }

  nodeTypeLabel(type?: LearningNodeType): string {
    const labels: Record<LearningNodeType, string> = {
      FUNDAMENTAL: 'پایه', SKILL: 'مهارت', TOPIC: 'موضوع', PROJECT: 'پروژه',
      MILESTONE: 'نقطه عطف', OPTIONAL: 'اختیاری', SPECIALIZATION: 'تخصص',
    };
    return labels[type || 'SKILL'];
  }

  nodeIcon(type?: LearningNodeType): string {
    const icons: Record<LearningNodeType, string> = {
      FUNDAMENTAL: 'foundation', SKILL: 'psychology', TOPIC: 'menu_book', PROJECT: 'terminal',
      MILESTONE: 'emoji_events', OPTIONAL: 'tune', SPECIALIZATION: 'account_tree',
    };
    return icons[type || 'SKILL'];
  }

  nodePositionForDisplay(item: GraphNodeView): { x: number; y: number } {
    return this.nodePosition(item.node, item.stageIndex, item.nodeIndex);
  }

  nodeMatchesSearch(item: GraphNodeView): boolean {
    return this.visibleGraphNodes().some((visible) => visible.nodeKey === item.nodeKey);
  }

  stageLaneX(index: number): number { return 18 + index * 330; }
  stageLaneWidth(): number { return 310; }
  canvasPixelWidth(): number { return Math.max(740, Math.min(5600, Math.round(this.canvasViewBox().width * 0.72))); }
  canvasPixelHeight(): number { return Math.round(this.canvasPixelWidth() * this.canvasViewBox().height / this.canvasViewBox().width); }
  edgePath(edge: GraphEdgeView): string {
    const direction = edge.to.x >= edge.from.x ? 1 : -1;
    const startX = edge.from.x + direction * (this.nodeWidth / 2);
    const endX = edge.to.x - direction * (this.nodeWidth / 2);
    const control = Math.max(46, Math.abs(endX - startX) * 0.45);
    return `M ${startX} ${edge.from.y} C ${startX + direction * control} ${edge.from.y}, ${endX - direction * control} ${edge.to.y}, ${endX} ${edge.to.y}`;
  }

  private resolveGraphNodeReference(reference: string, nodes = this.graphNodes()): GraphNodeView | undefined {
    const direct = nodes.find((item) => item.nodeKey === reference || item.node._id === reference || item.node.id === reference);
    if (direct) return direct;
    const matches = nodes.filter((item) => this.getNodeCourseIds(item.node).includes(reference));
    return matches.length === 1 ? matches[0] : undefined;
  }

  private getNodeCourseIds(node: ICourseNode): string[] {
    const ids: string[] = [];
    const primary = typeof node.course === 'string' ? node.course : node.course?._id;
    if (primary) ids.push(primary);
    for (const link of node.relatedCourses || []) {
      const id = typeof link.course === 'string' ? link.course : link.course?._id;
      if (id) ids.push(id);
    }
    return [...new Set(ids)];
  }

  isNodeSelected(key: string): boolean { return this.selectedNodeKeys().has(key); }
  isEdgeSelected(edge: GraphEdgeView): boolean {
    return this.selectedNodeKey() === edge.toKey && this.connectFromKey() === edge.fromKey;
  }

  isEdgeHighlighted(edge: GraphEdgeView): boolean {
    const selected = this.selectedNodeKeys();
    return selected.has(edge.fromKey) || selected.has(edge.toKey) ||
      this.selectedNodeKey() === edge.fromKey || this.selectedNodeKey() === edge.toKey ||
      (this.connectFromKey() === edge.fromKey && this.selectedNodeKey() === edge.toKey);
  }

  clearGraphSelection(): void {
    this.selectedNodeKey.set(null);
    this.selectedNodeKeys.set(new Set());
    this.connectFromKey.set(null);
  }

  fitCanvas(): void {
    const nodes = this.graphNodes();
    const width = Math.max(1400, this.stages().length * 330, ...nodes.map((node) => node.position.x + this.nodeWidth));
    const height = Math.max(760, ...nodes.map((node) => node.position.y + this.nodeHeight));
    this.canvasViewBox.set({ x: 0, y: 0, width: width + 40, height: height + 80 });
  }

  resetCanvas(): void { this.fitCanvas(); }
  zoomIn(): void { this.zoomCanvas(0.82); }
  zoomOut(): void { this.zoomCanvas(1.22); }
  private zoomCanvas(factor: number, anchor?: { x: number; y: number }): void {
    const box = this.canvasViewBox();
    const center = anchor || { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const width = Math.min(6000, Math.max(420, box.width * factor));
    const height = Math.min(4000, Math.max(320, box.height * factor));
    const ratio = width / box.width;
    this.canvasViewBox.set({
      x: Math.max(-500, center.x - (center.x - box.x) * ratio),
      y: Math.max(-500, center.y - (center.y - box.y) * ratio),
      width,
      height,
    });
  }

  onCanvasWheel(event: WheelEvent): void {
    event.preventDefault();
    const svg = event.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const box = this.canvasViewBox();
    const anchor = {
      x: box.x + ((event.clientX - rect.left) / rect.width) * box.width,
      y: box.y + ((event.clientY - rect.top) / rect.height) * box.height,
    };
    this.zoomCanvas(event.deltaY < 0 ? 0.9 : 1.1, anchor);
  }

  beginCanvasPan(event: PointerEvent): void {
    if (event.button !== 0 || this.connectMode()) return;
    const svg = event.currentTarget as SVGSVGElement;
    svg.setPointerCapture(event.pointerId);
    this.panState = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      viewBox: { ...this.canvasViewBox() },
    };
  }

  beginNodeDrag(event: PointerEvent, item: GraphNodeView): void {
    event.stopPropagation();
    if (event.button !== 0 || this.connectMode()) return;
    const svg = (event.currentTarget as SVGGElement).ownerSVGElement;
    svg?.setPointerCapture(event.pointerId);
    this.selectedNodeKey.set(item.nodeKey);
    if (!event.shiftKey && !this.selectedNodeKeys().has(item.nodeKey)) this.selectedNodeKeys.set(new Set([item.nodeKey]));
    this.nodeDragState = {
      pointerId: event.pointerId,
      nodeKey: item.nodeKey,
      clientX: event.clientX,
      clientY: event.clientY,
      position: this.nodePosition(item.node, item.stageIndex, item.nodeIndex),
    };
    this.dragMoved = false;
  }

  onCanvasPointerMove(event: PointerEvent): void {
    const nodeDrag = this.nodeDragState;
    if (nodeDrag?.pointerId === event.pointerId) {
      const svg = document.getElementById('admin-roadmap-canvas') as SVGSVGElement | null;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const box = this.canvasViewBox();
      const x = nodeDrag.position.x + ((event.clientX - nodeDrag.clientX) * box.width) / rect.width;
      const y = nodeDrag.position.y + ((event.clientY - nodeDrag.clientY) * box.height) / rect.height;
      this.dragMoved ||= Math.abs(event.clientX - nodeDrag.clientX) + Math.abs(event.clientY - nodeDrag.clientY) > 3;
      this.dragPreview.set({ nodeKey: nodeDrag.nodeKey, position: { x: Math.max(40, Math.min(9800, x)), y: Math.max(80, Math.min(9800, y)) } });
      return;
    }
    const pan = this.panState;
    if (pan?.pointerId === event.pointerId) {
      const svg = document.getElementById('admin-roadmap-canvas') as SVGSVGElement | null;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dx = ((event.clientX - pan.clientX) * pan.viewBox.width) / rect.width;
      const dy = ((event.clientY - pan.clientY) * pan.viewBox.height) / rect.height;
      this.canvasViewBox.set({ ...pan.viewBox, x: pan.viewBox.x - dx, y: pan.viewBox.y - dy });
    }
  }

  onCanvasPointerUp(event: PointerEvent): void {
    if (this.nodeDragState?.pointerId === event.pointerId) {
      const { nodeKey } = this.nodeDragState;
      const position = this.dragPreview()?.position;
      this.nodeDragState = null;
      this.dragPreview.set(null);
      if (this.dragMoved && position) this.commitNodePosition(nodeKey, position);
      this.dragMoved = false;
    }
    if (this.panState?.pointerId === event.pointerId) this.panState = null;
  }

  private commitNodePosition(nodeKey: string, position: { x: number; y: number }): void {
    const item = this.graphNodes().find((node) => node.nodeKey === nodeKey);
    if (!item) return;
    const targetStage = Math.max(0, Math.min(this.stages().length - 1, Math.round((position.x - 165) / 330)));
    if (targetStage !== item.stageIndex) {
      this.moveNodeToStage(nodeKey, targetStage, position);
      return;
    }
    this.patchNode(nodeKey, { position });
  }

  onGraphNodeClick(event: Event, nodeKey: string): void {
    event.stopPropagation();
    const shiftKey = !!(event as MouseEvent | KeyboardEvent).shiftKey;
    if (this.connectMode()) {
      const from = this.connectFromKey();
      if (!from) {
        this.connectFromKey.set(nodeKey);
        this.toast.info('گره مقصد را انتخاب کنید؛ فلش از پیش‌نیاز به مقصد رسم می‌شود');
      } else if (from === nodeKey) {
        this.connectFromKey.set(null);
      } else {
        this.addGraphConnection(from, nodeKey, this.optionalConnection());
        this.connectFromKey.set(null);
      }
      return;
    }
    if (shiftKey) {
      const next = new Set(this.selectedNodeKeys());
      if (next.has(nodeKey)) {
        next.delete(nodeKey);
        if (this.selectedNodeKey() === nodeKey) this.selectedNodeKey.set([...next].at(-1) || null);
      } else {
        next.add(nodeKey);
        this.selectedNodeKey.set(nodeKey);
      }
      this.selectedNodeKeys.set(next);
    } else {
      this.selectedNodeKey.set(nodeKey);
      this.selectedNodeKeys.set(new Set([nodeKey]));
    }
  }

  onGraphNodeKeydown(event: KeyboardEvent, nodeKey: string): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    this.onGraphNodeClick(event, nodeKey);
  }

  toggleConnectMode(): void {
    this.connectMode.update((value) => !value);
    this.connectFromKey.set(null);
    if (this.connectMode()) this.toast.info('ابتدا پیش‌نیاز و سپس گره مقصد را انتخاب کنید');
  }

  private createsCycle(fromKey: string, toKey: string): boolean {
    const adjacency = new Map<string, string[]>();
    for (const edge of this.graphEdges()) adjacency.set(edge.fromKey, [...(adjacency.get(edge.fromKey) || []), edge.toKey]);
    const pending = [toKey];
    const seen = new Set<string>();
    while (pending.length) {
      const current = pending.pop()!;
      if (current === fromKey) return true;
      if (seen.has(current)) continue;
      seen.add(current);
      pending.push(...(adjacency.get(current) || []));
    }
    return false;
  }

  addGraphConnection(fromKey: string, toKey: string, optional: boolean): void {
    if (fromKey === toKey || this.createsCycle(fromKey, toKey)) {
      this.toast.error('این اتصال یک چرخه وابستگی ایجاد می‌کند');
      return;
    }
    const target = this.graphNodes().find((item) => item.nodeKey === toKey);
    if (!target) return;
    const field = optional ? 'optionalPrerequisites' : 'prerequisites';
    const otherField = optional ? 'prerequisites' : 'optionalPrerequisites';
    const values = [...(target.node[field] || [])];
    if (values.includes(fromKey)) return;
    const otherValues = (target.node[otherField] || []).filter((reference) => {
      const resolved = this.resolveGraphNodeReference(String(reference));
      return (resolved?.nodeKey || String(reference)) !== fromKey;
    });
    this.patchNode(toKey, { [field]: [...values, fromKey], [otherField]: otherValues });
    this.selectedNodeKey.set(toKey);
  }

  removeGraphConnection(edge: GraphEdgeView, event: MouseEvent, requireAltKey = false): void {
    event.stopPropagation();
    if (requireAltKey && !event.altKey) {
      this.toast.info('برای حذف مستقیم پیوند، Alt را نگه دارید؛ یا از بخش پیش‌نیازهای گره استفاده کنید');
      return;
    }
    const item = this.graphNodes().find((node) => node.nodeKey === edge.toKey);
    if (!item) return;
    const field = edge.optional ? 'optionalPrerequisites' : 'prerequisites';
    this.patchNode(edge.toKey, { [field]: (item.node[field] || []).filter((reference) => {
      const resolved = this.resolveGraphNodeReference(String(reference));
      return (resolved?.nodeKey || String(reference)) !== edge.fromKey;
    }) });
  }

  private cloneStages(): IStage[] { return JSON.parse(JSON.stringify(this.stages())); }

  private patchNode(nodeKey: string, patch: Partial<ICourseNode>): void {
    const next = this.cloneStages();
    let found = false;
    next.forEach((stage, stageIndex) => stage.courses.forEach((node, nodeIndex) => {
      if (this.nodeStableKey(node, stageIndex, nodeIndex) === nodeKey) {
        stage.courses[nodeIndex] = { ...node, ...patch };
        found = true;
      }
    }));
    if (found) this.updateStages(next);
  }

  addGraphNode(stageIndex = this.selectedGraphNode()?.stageIndex ?? 0): void {
    const next = this.cloneStages();
    if (!next.length) {
      next.push({
        _id: this.newObjectIdString(),
        title: 'شروع مسیر', description: '', icon: '🚀', color: '#6c5ce7', order: 0, courses: [],
      });
      stageIndex = 0;
    }
    const safeStageIndex = Math.max(0, Math.min(stageIndex, next.length - 1));
    const stage = next[safeStageIndex];
    const nodeKey = this.createNodeKey();
    const node: ICourseNode = {
      nodeKey,
      nodeType: 'SKILL',
      title: 'مهارت جدید',
      description: '',
      relatedCourses: [],
      order: stage.courses.length,
      isRequired: true,
      requiresCourse: false,
      prerequisites: [],
      optionalPrerequisites: [],
      estimatedDuration: 0,
      learningObjectives: [],
      externalResources: [],
      practicalAssignments: [],
      completionCriteria: [],
      position: { x: 165 + safeStageIndex * 330, y: 130 + stage.courses.length * 150 },
    };
    stage.courses.push(node);
    this.updateStages(next);
    this.selectedNodeKey.set(nodeKey);
    this.selectedNodeKeys.set(new Set([nodeKey]));
  }

  addBranch(): void {
    const ref = this.dialog.open(StageEditorComponent, {
      width: '620px', maxWidth: '95vw', panelClass: 'custom-stage-dialog-panel', data: { mode: 'create' },
    });
    ref.afterClosed().subscribe((stageData) => {
      if (!stageData) return;
      const branchKey = `branch_${Date.now().toString(36)}`;
      this.updateStages([...this.stages(), {
        ...stageData,
        _id: this.newObjectIdString(),
        order: this.stages().length,
        branchKey,
        branchTitle: stageData.title,
        courses: [],
      }]);
      this.fitCanvas();
    });
  }

  private createNodeKey(): string {
    return `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  }

  private newObjectIdString(): string {
    return Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  }

  moveNodeToStage(nodeKey: string, targetStageIndex: number, position?: { x: number; y: number }): void {
    const next = this.cloneStages();
    let moved: ICourseNode | undefined;
    for (let stageIndex = 0; stageIndex < next.length; stageIndex++) {
      const nodeIndex = next[stageIndex].courses.findIndex((node, index) =>
        this.nodeStableKey(node, stageIndex, index) === nodeKey,
      );
      if (nodeIndex >= 0) {
        moved = next[stageIndex].courses.splice(nodeIndex, 1)[0];
        break;
      }
    }
    if (!moved || !next[targetStageIndex]) return;
    moved.order = next[targetStageIndex].courses.length;
    moved.position = position || { x: 165 + targetStageIndex * 330, y: 130 + moved.order * 150 };
    next[targetStageIndex].courses.push(moved);
    next.forEach((stage) => stage.courses.forEach((node, index) => node.order = index));
    this.updateStages(next);
  }

  autoArrangeGraph(): void {
    const next = this.cloneStages();
    next.forEach((stage, stageIndex) => stage.courses.forEach((node, nodeIndex) => {
      node.position = { x: 165 + stageIndex * 330, y: 130 + nodeIndex * 150 };
      node.order = nodeIndex;
    }));
    this.updateStages(next);
    this.fitCanvas();
    this.toast.success('نقشه راه مرتب شد؛ ذخیره خودکار انجام می‌شود');
  }

  private removeGraphNodes(selectedKeys: Set<string>, sourceStages = this.stages()): IStage[] {
    const selectedIdentifiers = new Set<string>(selectedKeys);
    for (const item of this.graphNodes()) {
      if (!selectedKeys.has(item.nodeKey)) continue;
      for (const identifier of [item.node._id, item.node.id, ...this.getNodeCourseIds(item.node)]) {
        if (identifier) selectedIdentifiers.add(String(identifier));
      }
    }
    const referenceIsSelected = (reference: string) => {
      if (selectedIdentifiers.has(reference)) return true;
      const resolved = this.resolveGraphNodeReference(reference);
      return !!resolved && selectedKeys.has(resolved.nodeKey);
    };
    const next = JSON.parse(JSON.stringify(sourceStages)) as IStage[];
    next.forEach((stage, stageIndex) => {
      stage.courses = stage.courses.filter((node, nodeIndex) =>
        !selectedKeys.has(this.nodeStableKey(node, stageIndex, nodeIndex)),
      );
      stage.courses.forEach((node) => {
        node.prerequisites = (node.prerequisites || []).filter((reference) => !referenceIsSelected(String(reference)));
        node.optionalPrerequisites = (node.optionalPrerequisites || []).filter((reference) => !referenceIsSelected(String(reference)));
      });
    });
    return next;
  }

  deleteSelectedGraphNodes(): void {
    const selectedKeys = this.selectedNodeKeys().size ? this.selectedNodeKeys() : new Set(this.selectedNodeKey() ? [this.selectedNodeKey()!] : []);
    if (!selectedKeys.size) return;
    this.updateStages(this.removeGraphNodes(selectedKeys));
    this.selectedNodeKey.set(null);
    this.selectedNodeKeys.set(new Set());
  }

  nodeCourseLinks(node: ICourseNode): Array<{ course: ICourseRef | string; order: number; isRequired: boolean }> {
    if (node.relatedCourses?.length) return node.relatedCourses;
    return node.course ? [{ course: node.course, order: 0, isRequired: true }] : [];
  }

  nodeCourseId(link: { course: ICourseRef | string }): string {
    return typeof link.course === 'string' ? link.course : link.course?._id || '';
  }

  nodeCourseTitle(link: { course: ICourseRef | string }): string {
    return typeof link.course === 'string' ? 'دوره مرتبط' : link.course?.title || 'دوره مرتبط';
  }

  nodeCourseSlug(link: { course: ICourseRef | string }): string {
    return typeof link.course === 'string' ? '' : link.course?.slug || '';
  }

  openNodeCourse(courseSlug: string): void {
    if (courseSlug) window.open(`/course/${encodeURIComponent(courseSlug)}`, '_blank', 'noopener');
  }

  openCoursePickerForSelectedNode(): void {
    const selected = this.selectedGraphNode();
    if (!selected) return;
    const excludedIds = this.graphNodes().flatMap((item) => this.getNodeCourseIds(item.node));
    const ref = this.dialog.open(CoursePickerDialogComponent, {
      width: '720px', maxWidth: '95vw', panelClass: 'custom-dialog-panel',
      data: { mode: 'create', excludeIds: excludedIds },
    });
    ref.afterClosed().subscribe((result) => {
      const courses = Array.isArray(result) ? result : result ? [result] : [];
      if (!courses.length) return;
      const links = this.nodeCourseLinks(selected.node).map((link) => ({ ...link }));
      for (const picked of courses) {
        const course = picked.course as ICourseRef;
        if (!course?._id || links.some((link) => this.nodeCourseId(link) === course._id)) continue;
        links.push({ course, order: links.length, isRequired: true });
      }
      this.patchNode(selected.nodeKey, {
        course: selected.node.course || links[0]?.course || null,
        relatedCourses: links,
        title: selected.node.title || (typeof links[0]?.course === 'object' ? links[0].course.title : ''),
        estimatedDuration: selected.node.estimatedDuration || courses.reduce((sum: number, item: any) => sum + (item.course?.totalDuration || 0), 0),
      });
    });
  }

  removeNodeCourse(nodeKey: string, courseId: string): void {
    const selected = this.graphNodes().find((item) => item.nodeKey === nodeKey);
    if (!selected) return;
    const links = this.nodeCourseLinks(selected.node).filter((link) => this.nodeCourseId(link) !== courseId);
    links.forEach((link, index) => link.order = index);
    this.patchNode(nodeKey, { relatedCourses: links, course: links[0]?.course || null });
  }

  updateNodeField<K extends keyof ICourseNode>(nodeKey: string, field: K, value: ICourseNode[K]): void {
    this.patchNode(nodeKey, { [field]: value } as Partial<ICourseNode>);
  }

  updateNodeDuration(nodeKey: string, minutes: unknown): void {
    const duration = Math.max(0, Math.min(525600, Number(minutes) || 0)) * 60;
    this.updateNodeField(nodeKey, 'estimatedDuration', duration);
  }

  nodeDurationMinutes(node: ICourseNode): number {
    return Math.round((Number(node.estimatedDuration) || 0) / 60);
  }

  addNodeListValue(
    nodeKey: string,
    field: 'learningObjectives' | 'practicalAssignments' | 'completionCriteria',
    control: FormControl<string>,
  ): void {
    const value = control.value.trim();
    const selected = this.selectedGraphNode();
    if (!value || !selected || selected.nodeKey !== nodeKey) return;
    const current = [...(selected.node[field] || [])];
    if (!current.includes(value)) current.push(value);
    this.patchNode(nodeKey, { [field]: current } as Partial<ICourseNode>);
    control.setValue('');
  }

  removeNodeListValue(nodeKey: string, field: 'learningObjectives' | 'practicalAssignments' | 'completionCriteria', value: string): void {
    const selected = this.graphNodes().find((item) => item.nodeKey === nodeKey);
    if (!selected) return;
    this.patchNode(nodeKey, { [field]: (selected.node[field] || []).filter((item) => item !== value) } as Partial<ICourseNode>);
  }

  addNodeResource(nodeKey: string): void {
    const title = this.newResourceTitleControl.value.trim();
    const url = this.newResourceUrlControl.value.trim();
    const selected = this.selectedGraphNode();
    if (!selected || selected.nodeKey !== nodeKey || !title || !url) return;
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid protocol');
    } catch {
      this.toast.error('نشانی منبع باید با http:// یا https:// آغاز شود');
      return;
    }
    this.patchNode(nodeKey, { externalResources: [...(selected.node.externalResources || []), { title, url }] });
    this.newResourceTitleControl.setValue('');
    this.newResourceUrlControl.setValue('');
  }

  removeNodeResource(nodeKey: string, url: string): void {
    const selected = this.graphNodes().find((item) => item.nodeKey === nodeKey);
    if (!selected) return;
    this.patchNode(nodeKey, { externalResources: (selected.node.externalResources || []).filter((item) => item.url !== url) });
  }

  nodePrerequisiteTitles(item: GraphNodeView, optional = false): string[] {
    const refs = optional ? item.node.optionalPrerequisites || [] : item.node.prerequisites || [];
    return refs.map((reference) => this.resolveGraphNodeReference(String(reference))?.node)
      .filter((node): node is ICourseNode => !!node)
      .map((node) => this.nodeTitle(node));
  }

  incomingGraphEdges(nodeKey: string): GraphEdgeView[] {
    return this.graphEdges().filter((edge) => edge.toKey === nodeKey);
  }

  toggleNodeCourseRequired(nodeKey: string, courseId: string, required: boolean): void {
    const selected = this.graphNodes().find((item) => item.nodeKey === nodeKey);
    if (!selected) return;
    const links = this.nodeCourseLinks(selected.node).map((link) =>
      this.nodeCourseId(link) === courseId ? { ...link, isRequired: required } : { ...link },
    );
    this.patchNode(nodeKey, { relatedCourses: links });
  }

  moveSelectedNode(event: Event, nodeKey: string): void {
    const stageIndex = Number((event.target as HTMLSelectElement).value);
    const item = this.graphNodes().find((node) => node.nodeKey === nodeKey);
    if (item && Number.isInteger(stageIndex) && stageIndex !== item.stageIndex) this.moveNodeToStage(nodeKey, stageIndex);
  }

  loadVersions(): void {
    if (!this.savedPathId) return;
    this.lpService.getVersions(this.savedPathId).subscribe({
      next: (res: any) => this.versions.set(res.data || []),
      error: () => this.toast.error('بارگذاری تاریخچه نسخه‌ها ناموفق بود'),
    });
    this.showVersionHistory.update((value) => !value);
  }

  rollbackPathToVersion(version: number): void {
    if (!this.savedPathId || !window.confirm(`نسخه ${version} را به‌عنوان نسخه جدید منتشر و به آن بازگردانید؟`)) return;
    this.saving.set(true);
    this.lpService.rollbackVersion(this.savedPathId, version, this.revision()).subscribe({
      next: (res: any) => {
        this.toast.success(`نسخه ${version} بازگردانی و منتشر شد`);
        this.showVersionHistory.set(false);
        this.loadPath(this.savedPathId!);
        if (typeof res?.data?.revision === 'number') this.revision.set(res.data.revision);
        this.saving.set(false);
      },
      error: (err: any) => {
        this.saving.set(false);
        this.toast.error(err?.error?.message || 'بازگردانی نسخه ناموفق بود');
      },
    });
  }

  private saveData(): Observable<any> {
    const data = this.buildPathData();
    return this.savedPathId
      ? this.lpService.update(this.savedPathId, data)
      : this.lpService.create(data);
  }

  saveDraft(isAutoSave = false): Observable<any> {
    if (!this.titleControl.value.trim()) {
      if (!isAutoSave) this.toast.error('عنوان مسیر را وارد کنید');
      return of(null);
    }
    if (this.saving()) {
      if (!isAutoSave) this.toast.info('ذخیره فعلی هنوز در حال انجام است');
      return of(null);
    }

    const savedEditCounter = this.editCounter;
    this.saving.set(true);
    this.saveState.set('saving');

    return this.saveData().pipe(
      tap({
        next: (res: any) => {
          this.lastSavedAt.set(new Date());
          if (typeof res?.data?.revision === 'number') this.revision.set(res.data.revision);
          if (res?.data?._id && !this.savedPathId) {
            this.savedPathId = res.data._id;
            this.isEditMode.set(true);
            window.history.replaceState({}, '', `/admin/learning-paths/${res.data._id}/edit`);
          }
          const changedDuringSave = savedEditCounter !== this.editCounter;
          if (!changedDuringSave && Array.isArray(res?.data?.stages)) this.stages.set(res.data.stages);
          this.saveState.set(changedDuringSave ? 'dirty' : 'saved');
          if (!isAutoSave) this.toast.success('تغییرات ذخیره شد ✅');
          if (changedDuringSave) this.triggerAutoSave();
        },
        error: (err: any) => {
          this.saveState.set('error');
          const msg = err?.error?.message || err?.message || 'خطا در ذخیره‌سازی';
          if (!isAutoSave) this.toast.error(msg);
        },
      }),
      finalize(() => {
        this.saving.set(false);
        if (savedEditCounter !== this.editCounter && this.saveState() === 'dirty') this.triggerAutoSave();
      }),
    );
  }

  publishPath(): void {
    if (!this.canPublish()) {
      this.toast.error('ابتدا چک‌لیست آمادگی را کامل کنید');
      return;
    }
    if (this.saving()) return;
    const publishEditCounter = this.editCounter;
    this.saving.set(true);

    this.saveData()
      .pipe(
        switchMap((res: any) => {
          if (res?.data?._id && !this.savedPathId) {
            this.savedPathId = res.data._id;
            this.isEditMode.set(true);
            window.history.replaceState({}, '', `/admin/learning-paths/${res.data._id}/edit`);
          }
          if (typeof res?.data?.revision === 'number') this.revision.set(res.data.revision);
          if (publishEditCounter !== this.editCounter) {
            this.saveState.set('dirty');
            this.triggerAutoSave();
            throw new Error('هنگام ذخیره مسیر تغییر دیگری انجام شد؛ تغییرات ذخیره می‌شوند، سپس دوباره انتشار را بزنید.');
          }
          if (Array.isArray(res?.data?.stages)) this.stages.set(res.data.stages);
          const pathId = res?.data?._id || this.savedPathId;
          if (!pathId) throw new Error('ابتدا مسیر را ذخیره کنید');
          return this.lpService.validateDraft(pathId).pipe(
            switchMap((validation: any) => {
              if (publishEditCounter !== this.editCounter) {
                this.saveState.set('dirty');
                this.triggerAutoSave();
                throw new Error('مسیر هنگام اعتبارسنجی تغییر کرد؛ پس از ذخیره دوباره انتشار را بزنید.');
              }
              const issues = validation?.data?.issues || [];
              if (!validation?.data?.valid) {
                throw new Error(issues.map((issue: any) => issue.message).join('؛ ') || 'نقشه راه معتبر نیست');
              }
              return this.lpService.publish(pathId, this.revision());
            }),
          );
        }),
      )
      .subscribe({
        next: (res: any) => {
          this.saving.set(false);
          if (typeof res?.data?.revision === 'number') this.revision.set(res.data.revision);
          this.status.set('published');
          if (publishEditCounter !== this.editCounter) {
            this.saveState.set('dirty');
            this.toast.info('نسخه منتشر شد؛ تغییراتی که هنگام انتشار انجام شد به‌عنوان پیش‌نویس ذخیره می‌شوند.');
            this.triggerAutoSave();
            return;
          }
          this.saveState.set('saved');
          this.toast.success('نسخه معتبر مسیر منتشر شد 🎉');
          setTimeout(() => this.router.navigate(['/admin/learning-paths']), 1000);
        },
        error: (err: any) => {
          this.saving.set(false);
          const msg = err?.error?.message || err?.message || 'خطا در انتشار مسیر';
          this.toast.error(msg);
        },
      });
  }

  private buildPathData(): Partial<ILearningPath> {
    const catValue = this.categoryControl.value;

    const data: any = {
      title: this.titleControl.value.trim(),
      subtitle: this.subtitleControl.value.trim(),
      shortDescription: this.shortDescriptionControl.value.trim(),
      description: this.descriptionControl.value.trim(),
      icon: this.iconControl.value,
      difficulty: this.difficultyControl.value,
      tags: this.tags(),
      targetAudience: this.targetAudience(),
      requiredKnowledge: this.requiredKnowledge(),
      learningOutcomes: this.learningOutcomes(),
      revision: this.revision(),
      hasCertificate: this.hasCertificateControl.value,
      certificateTitle: this.certificateTitleControl.value.trim(),
      isFeatured: this.isFeaturedControl.value,
      coverImage: this.coverImage(),
      stages: this.stages(),
    };

    if (catValue && /^[0-9a-fA-F]{24}$/.test(catValue)) {
      data.category = catValue;
    }

    return data;
  }

  setStep(step: BuilderStep): void {
    this.currentStep.set(step);
  }
  nextStep(): void {
    if (!this.isLastStep()) this.setStep(this.steps[this.currentStepIndex() + 1].id);
  }
  prevStep(): void {
    if (!this.isFirstStep()) this.setStep(this.steps[this.currentStepIndex() - 1].id);
  }
  toggleFocusMode(): void {
    this.focusMode.update((v) => !v);
  }
  goBack(): void {
    this.router.navigate(['/admin/learning-paths']);
  }

  canDeactivate(): boolean | Observable<boolean> {
    if (this.saving() || this.uploadingCover()) {
      this.toast.info('ذخیره یا بارگذاری فعلی هنوز کامل نشده است؛ پس از پایان دوباره خارج شوید.');
      return false;
    }
    if (this.saveState() !== 'dirty' && this.saveState() !== 'error') return true;
    if (!this.titleControl.value.trim()) {
      return window.confirm('پیش‌نویس عنوان ندارد و ذخیره نشده است. بدون نگهداری تغییرات خارج می‌شوید؟');
    }
    return this.saveDraft(true).pipe(
      map((response) => !!response && this.saveState() === 'saved'),
      catchError(() => of(false)),
    );
  }

  toggleEmojiPicker(e: Event): void {
    e.stopPropagation();
    this.showEmojiPicker.update((v) => !v);
  }
  selectEmoji(emoji: string): void {
    this.iconControl.setValue(emoji);
    this.showEmojiPicker.set(false);
  }

  selectCover(url: string): void {
    this.coverImage.set(url);
    this.showCoverGallery.set(false);
    this.markDirty();
  }

  removeCoverImage(): void {
    if (!this.coverImage()) return;
    this.coverImage.set('');
    this.markDirty();
  }

  triggerCoverUpload(inputElem: HTMLInputElement): void {
    inputElem.click();
  }

  // ✅ FIX #11: Upload to Cloudinary instead of Base64
  async handleCoverFile(event: any): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      this.toast.error('حداکثر حجم فایل ۵ مگابایت است');
      event.target.value = '';
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      this.toast.error('فقط فایل‌های JPEG، PNG و WebP مجاز هستند');
      event.target.value = '';
      return;
    }

    try {
      this.uploadingCover.set(true);
      this.saveState.set('saving');
      this.toast.info('در حال آپلود تصویر...');

      const res: any = await firstValueFrom(this.lpService.uploadCoverTemp(file));
      const url = res?.data?.url || res?.data?.coverImage;
      if (!url) throw new Error('URL از سرور دریافت نشد');

      this.coverImage.set(url);
      this.markDirty();
      this.saveState.set('saved');
      this.toast.success('تصویر با موفقیت آپلود شد ✅');
    } catch (err: any) {
      this.saveState.set('error');
      this.toast.error(err?.error?.message || 'آپلود تصویر ناموفق بود');
    } finally {
      this.uploadingCover.set(false);
      event.target.value = '';
    }
  }

  toggleStageList(): void {
    this.showStageList.update((isVisible) => !isVisible);
  }

  toggleStageExpansion(id: string): void {
    const newSet = new Set(this.expandedStages());
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    this.expandedStages.set(newSet);
  }

  expandAllStages(): void {
    this.expandedStages.set(new Set(this.stages().map((s) => s._id || (s as any).id)));
  }

  collapseAllStages(): void {
    this.expandedStages.set(new Set());
  }

  addNewStage(): void {
    const ref = this.dialog.open(StageEditorComponent, {
      width: '620px',
      maxWidth: '95vw',
      panelClass: 'custom-stage-dialog-panel',
      data: { mode: 'create' },
    });
    ref.afterClosed().subscribe((s) => {
      if (s) {
        const id = 'stage_' + Date.now();
        this.updateStages([
          ...this.stages(),
          { ...s, id, _id: id, order: this.stages().length, courses: [] },
        ]);
        this.toggleStageExpansion(id);
      }
    });
  }

  editStage(index: number): void {
    const ref = this.dialog.open(StageEditorComponent, {
      width: '620px',
      maxWidth: '95vw',
      panelClass: 'custom-stage-dialog-panel',
      data: { mode: 'edit', stage: this.stages()[index] },
    });
    ref.afterClosed().subscribe((s) => {
      if (s) {
        const next = [...this.stages()];
        next[index] = { ...next[index], ...s };
        this.updateStages(next);
      }
    });
  }

  removeStage(index: number): void {
    const stage = this.stages()[index];
    if (!stage) return;
    const removedKeys = new Set(stage.courses.map((node, nodeIndex) => this.nodeStableKey(node, index, nodeIndex)));
    const next = removedKeys.size ? this.removeGraphNodes(removedKeys) : this.cloneStages();
    next.splice(index, 1);
    this.updateStages(next);
    this.clearGraphSelection();
  }

  duplicateStage(index: number): void {
    const source = this.stages()[index];
    if (!source) return;
    const clone = JSON.parse(JSON.stringify(source)) as IStage & { id?: string };
    const newStageId = this.newObjectIdString();
    clone._id = newStageId;
    clone.id = newStageId;
    clone.title = `${source.title} (کپی)`;
    clone.order = index + 1;

    const aliasToNewKey = new Map<string, string>();
    const ambiguousAliases = new Set<string>();
    const sourceNodes = source.courses || [];
    const duplicateNodeKeys = sourceNodes.map(() => this.createNodeKey());
    sourceNodes.forEach((node, nodeIndex) => {
      const newKey = duplicateNodeKeys[nodeIndex];
      const aliases = [node.nodeKey, node._id, node.id, ...this.getNodeCourseIds(node)].filter(Boolean).map(String);
      for (const alias of aliases) {
        if (aliasToNewKey.has(alias)) ambiguousAliases.add(alias);
        else aliasToNewKey.set(alias, newKey);
      }
    });
    for (const alias of ambiguousAliases) aliasToNewKey.delete(alias);

    clone.courses = sourceNodes.map((node, nodeIndex) => {
      const clonedNode = { ...node, nodeKey: duplicateNodeKeys[nodeIndex], order: nodeIndex, course: null, relatedCourses: [] } as ICourseNode;
      delete clonedNode._id;
      delete clonedNode.id;
      clonedNode.prerequisites = (node.prerequisites || []).map((reference) => aliasToNewKey.get(String(reference)) || String(reference));
      clonedNode.optionalPrerequisites = (node.optionalPrerequisites || []).map((reference) => aliasToNewKey.get(String(reference)) || String(reference));
      clonedNode.position = { x: 165 + (index + 1) * 330, y: 130 + nodeIndex * 150 };
      clonedNode.requiresCourse = false;
      return clonedNode;
    });
    const next = [...this.stages()];
    next.splice(index + 1, 0, clone);
    this.updateStages(next);
    this.fitCanvas();
    this.toast.info('ساختار مرحله کپی شد؛ دوره‌ها برای جلوگیری از اتصال تکراری به گره‌های نسخه جدید متصل نشده‌اند.');
  }

  onStageDrop(event: CdkDragDrop<IStage[]>): void {
    const next = [...this.stages()];
    moveItemInArray(next, event.previousIndex, event.currentIndex);
    this.updateStages(next);
  }

  openCoursePicker(stageIndex: number): void {
    const ref = this.dialog.open(CoursePickerDialogComponent, {
      width: '720px',
      maxWidth: '95vw',
      panelClass: 'custom-dialog-panel',
      data: {
        mode: 'create',
        excludeIds: this.stages()[stageIndex].courses.map((c) =>
          typeof c.course === 'object' ? (c.course as any)._id : c.course,
        ),
      },
    });
    ref.afterClosed().subscribe((res) => {
      if (!res) return;
      const nodes = Array.isArray(res) ? res : [res];
      if (!nodes.length) return;

      const next = [...this.stages()];
      for (const node of nodes) {
        const nodeOrder = next[stageIndex].courses.length;
        next[stageIndex].courses.push({
          nodeKey: this.createNodeKey(),
          nodeType: 'SKILL',
          title: node.course?.title || '',
          course: node.course,
          relatedCourses: node.course ? [{ course: node.course, order: 0, isRequired: true }] : [],
          order: nodeOrder,
          isRequired: node.isRequired ?? true,
          prerequisites: node.prerequisites ?? [],
          optionalPrerequisites: [],
          estimatedDuration: node.course?.totalDuration || 0,
          position: { x: 165 + stageIndex * 330, y: 130 + nodeOrder * 150 },
          requiresCourse: true,
          isPublished: true,
        });
      }
      this.updateStages(next);
    });
  }

  editCourseNode(sIdx: number, cIdx: number): void {
    const cn = this.stages()[sIdx].courses[cIdx];
    const ref = this.dialog.open(CoursePickerDialogComponent, {
      width: '520px',
      maxWidth: '95vw',
      panelClass: 'custom-dialog-panel',
      data: { mode: 'edit', courseNode: cn },
    });
    ref.afterClosed().subscribe((res) => {
      if (res) {
        const next = [...this.stages()];
        next[sIdx].courses[cIdx] = { ...next[sIdx].courses[cIdx], ...res };
        this.updateStages(next);
      }
    });
  }

  removeCourseNode(sIdx: number, cIdx: number): void {
    const node = this.stages()[sIdx]?.courses[cIdx];
    if (!node) return;
    const key = this.nodeStableKey(node, sIdx, cIdx);
    this.updateStages(this.removeGraphNodes(new Set([key])));
    if (this.selectedNodeKey() === key) this.clearGraphSelection();
  }

  onCourseDrop(event: CdkDragDrop<any[]>, stageIndex: number): void {
    const next = [...this.stages()];
    moveItemInArray(next[stageIndex].courses, event.previousIndex, event.currentIndex);
    this.updateStages(next);
  }

  addArrayItem(ctrl: FormControl, signalRef: ReturnType<typeof signal<string[]>>): void {
    const val = ctrl.value?.trim();
    if (val && !signalRef().includes(val)) {
      signalRef.set([...signalRef(), val]);
      this.markDirty();
    }
    ctrl.setValue('');
  }

  removeArrayItem(item: string, signalRef: ReturnType<typeof signal<string[]>>): void {
    signalRef.set(signalRef().filter((x) => x !== item));
    this.markDirty();
  }

  onChipKeydown(
    e: KeyboardEvent,
    ctrl: FormControl,
    signalRef: ReturnType<typeof signal<string[]>>,
  ): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      this.addArrayItem(ctrl, signalRef);
    } else if (e.key === 'Backspace' && !ctrl.value && signalRef().length) {
      signalRef.set(signalRef().slice(0, -1));
      this.markDirty();
    }
  }

  openPreview(): void {
    this.dialog.open(PathPreviewComponent, {
      width: '760px',
      maxWidth: '95vw',
      panelClass: 'preview-dialog-panel',
      data: this.buildPathData(),
    });
  }

  confirmDelete(): void {
    if (!this.savedPathId) {
      this.goBack();
      return;
    }
    if (!window.confirm('این مسیر فقط در صورتی حذف می‌شود که سابقه ثبت‌نام دانشجو نداشته باشد. ادامه می‌دهید؟')) return;
    this.lpService.delete(this.savedPathId).subscribe({
      next: () => {
        this.toast.success('مسیر حذف شد');
        this.router.navigate(['/admin/learning-paths']);
      },
      error: (err: any) => this.toast.error(err?.error?.message || 'مسیر دارای سابقه دانشجو است؛ آن را آرشیو کنید'),
    });
  }

  duplicatePath(): void {
    if (!this.savedPathId) {
      this.toast.info('ابتدا مسیر را ذخیره کنید');
      return;
    }
    this.lpService.duplicate(this.savedPathId).subscribe({
      next: (res: any) => {
        const duplicateId = res?.data?._id;
        if (!duplicateId) {
          this.toast.error('شناسه مسیر کپی‌شده دریافت نشد');
          return;
        }
        this.toast.success('پیش‌نویس مستقل ایجاد شد');
        this.router.navigate(['/admin/learning-paths', duplicateId, 'edit']);
      },
      error: (err: any) => this.toast.error(err?.error?.message || 'کپی مسیر ناموفق بود'),
    });
  }

  getStageId(s: any): string {
    return s._id || s.id;
  }
  getCourseId(c: any): string {
    return typeof c.course === 'object' ? c.course._id : c.course;
  }
  getCourseTitle(c: any): string {
    return typeof c.course === 'object' ? c.course.title : 'دوره';
  }
  getCourseHue(c: any): number {
    return typeof c.course === 'object' ? c.course.hue || 210 : 210;
  }
  getCourseIcon(c: any): string {
    return typeof c.course === 'object' ? c.course.icon : '';
  }
  getCourseLectures(c: any): number {
    return typeof c.course === 'object' ? c.course.totalLectures || 0 : 0;
  }
  getCourseRating(c: any): number {
    return typeof c.course === 'object' ? c.course.averageRating || 0 : 0;
  }
}