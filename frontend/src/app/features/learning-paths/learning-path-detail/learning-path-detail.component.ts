// frontend/src/app/features/learning-paths/learning-path-detail/learning-path-detail.component.ts

import {
  Component,
  OnInit,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
  HostListener,
  PLATFORM_ID,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { catchError, map, of, switchMap, forkJoin, startWith } from 'rxjs';

import {
  LearningPathService,
  ILearningPath,
  ILearningPathEnrollment,
  ICourseNode,
  ICourseRef,
  IStage,
  LearningNodeStatus,
} from '../../../services/learning-path.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { DurationPipe } from '../../../shared/pipes/duration.pipe';
import { FaNumPipe } from '../../../shared/pipes/fa-num.pipe';
import { MarkdownPipe } from '../../../shared/pipes/markdown.pipe';

type StudentGraphNode = {
  node: ICourseNode;
  nodeKey: string;
  stage: IStage;
  stageIndex: number;
  nodeIndex: number;
  position: { x: number; y: number };
};
type StudentGraphEdge = {
  fromKey: string;
  toKey: string;
  optional: boolean;
  from: { x: number; y: number };
  to: { x: number; y: number };
};
type StudentViewBox = { x: number; y: number; width: number; height: number };
type StudentNodeState = { nodeKey: string; status: LearningNodeStatus; startedAt?: Date; completedAt?: Date };

@Component({
  selector: 'app-learning-path-detail',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    ReactiveFormsModule,
    MatIconModule,
    MatButtonModule,
    DurationPipe,
    FaNumPipe,
    MarkdownPipe,
  ],
  templateUrl: './learning-path-detail.component.html',
  styleUrls: ['./learning-path-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LearningPathDetailComponent implements OnInit {
  private lpService = inject(LearningPathService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private authService = inject(AuthService);
  private toast = inject(ToastService);
  private platformId = inject(PLATFORM_ID);

  // ─── State ───
  readonly path = signal<ILearningPath | null>(null);
  readonly enrollment = signal<ILearningPathEnrollment | null>(null);
  readonly nodeProgress = signal<Map<string, StudentNodeState>>(new Map());
  readonly selectedRoadmapNodeKey = signal<string | null>(null);
  readonly branchFilter = signal<string | null>(null);
  readonly roadmapSearch = new FormControl('', { nonNullable: true });
  readonly roadmapSearchValue = toSignal(
    this.roadmapSearch.valueChanges.pipe(startWith(this.roadmapSearch.value)),
    { initialValue: '' },
  );
  readonly roadmapViewBox = signal<StudentViewBox>({ x: 0, y: 0, width: 1400, height: 760 });
  readonly roadmapViewBoxString = computed(() => {
    const box = this.roadmapViewBox();
    return `${box.x} ${box.y} ${box.width} ${box.height}`;
  });
  readonly roadmapZoomPercent = computed(() => Math.round((1400 / this.roadmapViewBox().width) * 100));
  readonly startingNodeKey = signal<string | null>(null);
  private roadmapPanState: { pointerId: number; clientX: number; clientY: number; viewBox: StudentViewBox } | null = null;
  readonly loading = signal(true);
  readonly enrolling = signal(false);
  readonly completedCourseIds = signal<Set<string>>(new Set());

  /** مراحلی که توسط کاربر جمع شده‌اند */
  readonly collapsedStages = signal<Set<number>>(new Set());

  /** شاخص مرحلهٔ فعال برای ناوبری چسبان */
  readonly activeStageIndex = signal(0);

  /** نمایش نوار ناوبری چسبان پس از اسکرول از هیرو */
  readonly showStickyNav = signal(false);

  // ─── مسیرهای پیشنهادی ───
  readonly relatedPaths = signal<ILearningPath[]>([]);
  readonly relatedLoading = signal(false);

  readonly suggestions = computed(() => {
    const currentId = this.path()?._id;
    return this.relatedPaths()
      .filter((p) => p._id !== currentId)
      .slice(0, 4);
  });

  readonly hasSuggestions = computed(() => !this.relatedLoading() && this.suggestions().length > 0);

  readonly isAuthenticated = this.authService.isAuthenticated;

  // ─── آمار محاسبه‌شده ───

  /** تعداد کل دوره‌های اجباری در مسیر */
  readonly totalRequiredCourses = computed(() => {
    const p = this.path();
    if (!p) return 0;
    return (p.stages || []).reduce(
      (sum, s) => sum + (s.courses || []).filter((c) => c.isRequired).length,
      0,
    );
  });

  /** تعداد دوره‌های اجباری تکمیل‌شده */
  readonly completedRequiredCourses = computed(() => {
    const p = this.path();
    if (!p) return 0;
    return (p.stages || []).reduce(
      (sum, stage) => sum + (stage.courses || []).filter((node) => node.isRequired && this.isCourseCompleted(node)).length,
      0,
    );
  });

  /** درصد پیشرفت کلی */
  readonly overallProgress = computed(() => {
    const enr = this.enrollment();
    if (enr?.progress != null) return enr.progress;
    const total = this.totalRequiredCourses();
    if (total === 0) return 0;
    return Math.round((this.completedRequiredCourses() / total) * 100);
  });

  /** تعداد کل دوره‌ها (اجباری + اختیاری) */
  readonly totalCoursesCount = computed(() => {
    const p = this.path();
    if (!p) return 0;
    const fromStages = (p.stages || []).reduce((s, st) => s + (st.courses?.length || 0), 0);
    return fromStages || p.totalCourses || 0;
  });

  readonly roadmapGraphNodes = computed<StudentGraphNode[]>(() =>
    (this.path()?.stages || []).flatMap((stage, stageIndex) =>
      (stage.courses || []).map((node, nodeIndex) => ({
        node,
        nodeKey: this.studentNodeKey(node, stageIndex, nodeIndex),
        stage,
        stageIndex,
        nodeIndex,
        position: this.studentNodePosition(node, stageIndex, nodeIndex),
      })),
    ),
  );
  readonly totalLearningNodes = computed(() => this.roadmapGraphNodes().length);
  readonly linkedCoursesCount = computed(() => {
    const linkedIds = new Set<string>();
    for (const item of this.roadmapGraphNodes()) {
      this.studentCourseLinks(item.node).forEach((link, index) => {
        linkedIds.add(this.studentCourseId(link) || `${item.nodeKey}:${index}`);
      });
    }
    return linkedIds.size || this.path()?.totalCourses || 0;
  });
  readonly roadmapBranchOptions = computed(() => {
    const options = new Map<string, string>();
    for (const stage of this.path()?.stages || []) {
      const key = stage.branchKey || 'main';
      if (!options.has(key)) options.set(key, stage.branchTitle || (key === 'main' ? 'مسیر اصلی' : stage.title));
    }
    return [...options].map(([key, label]) => ({ key, label }));
  });
  readonly visibleRoadmapNodes = computed(() => {
    const branch = this.branchFilter();
    return this.roadmapGraphNodes().filter((item) => !branch || (item.stage.branchKey || 'main') === branch);
  });
  readonly roadmapGraphEdges = computed<StudentGraphEdge[]>(() => {
    const nodes = this.roadmapGraphNodes();
    const edges: StudentGraphEdge[] = [];
    for (const target of nodes) {
      for (const reference of target.node.prerequisites || []) {
        const source = this.resolveStudentNodeReference(String(reference), nodes);
        if (source && source.nodeKey !== target.nodeKey) edges.push({ fromKey: source.nodeKey, toKey: target.nodeKey, optional: false, from: source.position, to: target.position });
      }
      for (const reference of target.node.optionalPrerequisites || []) {
        const source = this.resolveStudentNodeReference(String(reference), nodes);
        if (source && source.nodeKey !== target.nodeKey) edges.push({ fromKey: source.nodeKey, toKey: target.nodeKey, optional: true, from: source.position, to: target.position });
      }
    }
    return edges;
  });
  readonly visibleRoadmapEdges = computed(() => {
    const keys = new Set(this.visibleRoadmapNodes().map((node) => node.nodeKey));
    return this.roadmapGraphEdges().filter((edge) => keys.has(edge.fromKey) && keys.has(edge.toKey));
  });
  readonly selectedRoadmapNode = computed(() =>
    this.roadmapGraphNodes().find((item) => item.nodeKey === this.selectedRoadmapNodeKey()) || null,
  );
  readonly relatedRoadmapNodeKeys = computed(() => {
    const selected = this.selectedRoadmapNodeKey();
    if (!selected) return new Set<string>();
    const adjacency = new Map<string, string[]>();
    for (const edge of this.roadmapGraphEdges()) {
      adjacency.set(edge.fromKey, [...(adjacency.get(edge.fromKey) || []), edge.toKey]);
      adjacency.set(edge.toKey, [...(adjacency.get(edge.toKey) || []), edge.fromKey]);
    }
    const related = new Set<string>([selected]);
    const pending = [selected];
    while (pending.length) {
      const current = pending.pop()!;
      for (const next of adjacency.get(current) || []) {
        if (related.has(next)) continue;
        related.add(next);
        pending.push(next);
      }
    }
    return related;
  });

  // ─── Metadata ───
  readonly difficultyMeta: Record<
    string,
    { label: string; color: string; bg: string; icon: string }
  > = {
    beginner: { label: 'مبتدی', color: '#4e9f3d', bg: '#e7f2e2', icon: 'sentiment_satisfied' },
    intermediate: { label: 'متوسط', color: '#dd9a28', bg: '#f8eeda', icon: 'psychology' },
    advanced: { label: 'پیشرفته', color: '#d94f6a', bg: '#fae6ea', icon: 'military_tech' },
    mixed: { label: 'ترکیبی', color: '#6c5ce7', bg: '#eae7fb', icon: 'auto_awesome' },
  };

  get currentDifficulty() {
    const diff = this.path()?.difficulty || 'mixed';
    return this.difficultyMeta[diff];
  }

  // ═══════════════════════════════════════════
  //  Lifecycle
  // ═══════════════════════════════════════════

  ngOnInit(): void {
    this.route.params.subscribe((params) => {
      if (params['slug']) {
        this.loadPath(params['slug']);
      }
    });
    this.loadRelatedPaths();
  }

  ngOnDestroy(): void {
    // Cleanup for HostListener (Angular handles this automatically, but good practice)
  }

  // ═══════════════════════════════════════════
  //  Scroll spy — تشخیص مرحلهٔ فعال
  // ═══════════════════════════════════════════

  @HostListener('window:focus')
  onWindowFocus(): void {
    const pathId = this.path()?._id;
    if (pathId && this.enrollment()) this.refreshRoadmapProgress(pathId);
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    // نمایش/مخفی‌سازی نوار چسبان
    const roadmap = document.getElementById('roadmap-section');
    if (roadmap) {
      const rect = roadmap.getBoundingClientRect();
      this.showStickyNav.set(rect.top < 120 && rect.bottom > 240);
    }

    // تشخیص مرحلهٔ فعال
    const stages = this.path()?.stages || [];
    let active = 0;
    for (let i = 0; i < stages.length; i++) {
      const el = document.getElementById(`stage-${i}`);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.top <= 180) active = i;
      else break;
    }
    if (this.activeStageIndex() !== active) {
      this.activeStageIndex.set(active);
    }
  }

  // ═══════════════════════════════════════════
  //  Data loading
  // ═══════════════════════════════════════════

  private loadRelatedPaths(): void {
    this.relatedLoading.set(true);

    // Fetch both featured and recent paths in parallel to avoid race conditions
    // and avoid polluting the service's internal paths signal
    forkJoin({
      featured: this.lpService.getAll({ limit: 7, sort: '-enrolledStudents' }),
      recent: this.lpService.getAll({ limit: 7, sort: '-createdAt' }),
    })
      .pipe(
        map(({ featured, recent }) => {
          const featuredList: ILearningPath[] = featured?.data || [];
          const recentList: ILearningPath[] = recent?.data || [];

          // Combine and deduplicate
          const combined = [...featuredList, ...recentList];
          const seen = new Set<string>();
          return combined.filter((p) => {
            if (!p?._id || seen.has(p._id)) return false;
            seen.add(p._id);
            return true;
          }).slice(0, 4); // Limit to 4 for suggestions
        }),
        catchError(() => of([] as ILearningPath[])),
      )
      .subscribe((list) => {
        this.relatedPaths.set(list);
        this.relatedLoading.set(false);
      });
  }

  private loadPath(slug: string): void {
    this.loading.set(true);
    this.lpService.getBySlug(slug).subscribe({
      next: (res: any) => {
        this.path.set(res.data);
        this.selectedRoadmapNodeKey.set(null);
        this.branchFilter.set(null);

        if (res.data.userEnrollment) {
          this.enrollment.set(res.data.userEnrollment);
          const completedSet = new Set<string>();
          for (const item of res.data.userEnrollment.completedCourses || []) {
            const courseId = typeof item.course === 'string' ? item.course : item.course?._id;
            if (courseId) completedSet.add(courseId);
          }
          this.completedCourseIds.set(completedSet);
          this.nodeProgress.set(new Map((res.data.userEnrollment.nodeProgress || []).map((state: StudentNodeState) => [state.nodeKey, state])));
        } else {
          this.enrollment.set(null);
          this.completedCourseIds.set(new Set());
          this.nodeProgress.set(new Map());
        }

        this.collapsedStages.set(new Set());
        this.loading.set(false);
        this.fitRoadmap();
        if (res.data.userEnrollment && res.data._id) this.refreshRoadmapProgress(res.data._id);
      },
      error: (err: any) => {
        this.loading.set(false);
        this.toast.error(err?.error?.message || 'مسیر یادگیری یافت نشد');
        this.router.navigate(['/learning-paths']);
      },
    });
  }

  // ═══════════════════════════════════════════
  //  Actions
  // ═══════════════════════════════════════════

  enroll(): void {
    if (!this.path()?._id) return;
    if (!this.isAuthenticated()) {
      this.router.navigate(['/auth/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    this.enrolling.set(true);
    this.lpService.enroll(this.path()!._id!).subscribe({
      next: () => {
        this.enrolling.set(false);
        this.toast.success('ثبت‌نام موفقیت‌آمیز بود 🎉');
        this.loadPath(this.route.snapshot.params['slug']);
      },
      error: (err: any) => {
        this.enrolling.set(false);
        this.toast.error(err?.error?.message || 'خطا در ثبت‌نام');
      },
    });
  }

  scrollToRoadmap(): void {
    this.scrollToEl('roadmap-section', 100);
  }

  scrollToStage(index: number): void {
    this.scrollToEl(`stage-${index}`, 140);
  }

  private scrollToEl(id: string, offset: number): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top, behavior: 'smooth' });
  }

  toggleStage(index: number): void {
    const next = new Set(this.collapsedStages());
    if (next.has(index)) next.delete(index);
    else next.add(index);
    this.collapsedStages.set(next);
  }

  isStageCollapsed(index: number): boolean {
    return this.collapsedStages().has(index);
  }

  expandAll(): void {
    this.collapsedStages.set(new Set());
  }

  collapseAll(): void {
    const all = (this.path()?.stages || []).map((_, i) => i);
    this.collapsedStages.set(new Set(all));
  }

  readonly allCollapsed = computed(() => {
    const total = this.path()?.stages?.length || 0;
    return total > 0 && this.collapsedStages().size === total;
  });

  // ═══════════════════════════════════════════
  //  Text helpers — رفع مشکل نمایش HTML خام
  // ═══════════════════════════════════════════

  /**
   * تبدیل HTML به متن ساده.
   * مشکل `<p>جنبه&nbsp;فقط&nbsp;تحلیلی&nbsp;دارد</p>` را حل می‌کند.
   */
  plainText(html?: string | null): string {
    if (!html) return '';
    return String(html)
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6])>/gi, ' ')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&zwnj;/gi, '\u200c')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** آیا این رشته محتوای معناداری دارد؟ (برای شرط @if) */
  hasText(html?: string | null): boolean {
    return this.plainText(html).length > 0;
  }

  textDirection(value: unknown): 'rtl' | 'ltr' {
    const firstLetter = Array.from(String(value || '')).find((character) => /\p{Letter}/u.test(character));
    if (!firstLetter) return 'rtl';
    return /\p{Script=Arabic}/u.test(firstLetter) ? 'rtl' : 'ltr';
  }

  // ═══════════════════════════════════════════
  //  Interactive student roadmap graph
  // ═══════════════════════════════════════════

  private studentNodeKey(node: ICourseNode, stageIndex: number, nodeIndex: number): string {
    return String(node.nodeKey || node._id || node.id || `legacy_${stageIndex}_${nodeIndex}`);
  }

  private studentNodePosition(node: ICourseNode, stageIndex: number, nodeIndex: number): { x: number; y: number } {
    const position = node.position;
    if (position && Number.isFinite(position.x) && Number.isFinite(position.y) && (position.x > 0 || position.y > 0)) {
      return { x: position.x, y: position.y };
    }
    return { x: 165 + stageIndex * 330, y: 125 + nodeIndex * 145 };
  }

  private studentCourseLinks(node: ICourseNode): Array<{ course: ICourseRef | string; order: number; isRequired: boolean }> {
    if (node.relatedCourses?.length) return node.relatedCourses;
    return node.course ? [{ course: node.course, order: 0, isRequired: true }] : [];
  }

  private studentCourseId(link: { course: ICourseRef | string }): string {
    return typeof link.course === 'string' ? link.course : link.course?._id || '';
  }

  private studentCourseTitle(link: { course: ICourseRef | string }): string {
    return typeof link.course === 'string' ? 'دوره آموزشی' : link.course?.title || 'دوره آموزشی';
  }

  private studentCourseSlug(link: { course: ICourseRef | string }): string {
    return typeof link.course === 'string' ? '' : link.course?.slug || '';
  }

  studentNodeTitle(node: ICourseNode): string {
    const primary = node.course && typeof node.course === 'object' ? node.course.title : '';
    return this.plainText(node.title || node.customTitle || primary || 'گره یادگیری');
  }

  graphNodeTitle(nodeKey: string): string {
    const node = this.roadmapGraphNodes().find((item) => item.nodeKey === nodeKey);
    return node ? this.studentNodeTitle(node.node) : 'گره حذف‌شده';
  }

  private studentNodeCourseIds(node: ICourseNode): string[] {
    return [...new Set(this.studentCourseLinks(node).map((link) => this.studentCourseId(link)).filter(Boolean))];
  }

  private resolveStudentNodeReference(reference: string, nodes = this.roadmapGraphNodes()): StudentGraphNode | undefined {
    const direct = nodes.find((item) => item.nodeKey === reference || item.node._id === reference || item.node.id === reference);
    if (direct) return direct;
    const matches = nodes.filter((item) => this.studentNodeCourseIds(item.node).includes(reference));
    return matches.length === 1 ? matches[0] : undefined;
  }

  studentEdgePath(edge: StudentGraphEdge): string {
    const direction = edge.to.x >= edge.from.x ? 1 : -1;
    const startX = edge.from.x + direction * 105;
    const endX = edge.to.x - direction * 105;
    const control = Math.max(44, Math.abs(endX - startX) * 0.45);
    return `M ${startX} ${edge.from.y} C ${startX + direction * control} ${edge.from.y}, ${endX - direction * control} ${edge.to.y}, ${endX} ${edge.to.y}`;
  }

  studentNodeStatus(nodeKey: string): LearningNodeStatus {
    const existing = this.nodeProgress().get(nodeKey)?.status;
    if (existing) return existing;
    const prerequisites = this.roadmapGraphEdges().filter((edge) => edge.toKey === nodeKey && !edge.optional);
    return prerequisites.every((edge) => this.nodeProgress().get(edge.fromKey)?.status === 'COMPLETED')
      ? 'AVAILABLE'
      : 'LOCKED';
  }

  studentNodeStatusLabel(status: LearningNodeStatus): string {
    const labels: Record<LearningNodeStatus, string> = {
      LOCKED: 'قفل‌شده', AVAILABLE: 'آماده شروع', IN_PROGRESS: 'در حال یادگیری',
      COMPLETED: 'تکمیل‌شده', SKIPPED: 'ردشده',
    };
    return labels[status];
  }

  studentNodeStatusIcon(status: LearningNodeStatus): string {
    const icons: Record<LearningNodeStatus, string> = {
      LOCKED: 'lock', AVAILABLE: 'play_arrow', IN_PROGRESS: 'hourglass_top',
      COMPLETED: 'check_circle', SKIPPED: 'skip_next',
    };
    return icons[status];
  }

  studentNodeTypeLabel(node: ICourseNode): string {
    const labels: Record<string, string> = {
      FUNDAMENTAL: 'پایه', SKILL: 'مهارت', TOPIC: 'موضوع', PROJECT: 'پروژه',
      MILESTONE: 'نقطه عطف', OPTIONAL: 'اختیاری', SPECIALIZATION: 'تخصص',
    };
    return labels[node.nodeType || 'SKILL'] || 'یادگیری';
  }

  studentNodeMatchesSearch(item: StudentGraphNode): boolean {
    const query = this.roadmapSearchValue().trim().toLocaleLowerCase();
    if (!query) return true;
    const courseTitles = this.studentCourseLinks(item.node).map((link) => this.studentCourseTitle(link)).join(' ');
    return `${this.studentNodeTitle(item.node)} ${item.node.description || ''} ${item.stage.title} ${courseTitles}`
      .toLocaleLowerCase().includes(query);
  }

  isStudentNodeHighlighted(nodeKey: string): boolean {
    return this.relatedRoadmapNodeKeys().has(nodeKey);
  }

  isStudentEdgeHighlighted(edge: StudentGraphEdge): boolean {
    const related = this.relatedRoadmapNodeKeys();
    return related.has(edge.fromKey) && related.has(edge.toKey);
  }

  roadmapLaneX(index: number): number { return 18 + index * 330; }
  roadmapLaneWidth(): number { return 310; }
  roadmapCanvasWidth(): number { return Math.max(740, Math.min(5600, Math.round(this.roadmapViewBox().width * 0.72))); }
  roadmapCanvasHeight(): number { return Math.round(this.roadmapCanvasWidth() * this.roadmapViewBox().height / this.roadmapViewBox().width); }

  fitRoadmap(): void {
    const nodes = this.roadmapGraphNodes();
    const width = Math.max(1400, (this.path()?.stages.length || 0) * 330, ...nodes.map((item) => item.position.x + 150));
    const height = Math.max(680, ...nodes.map((item) => item.position.y + 115));
    this.roadmapViewBox.set({ x: 0, y: 0, width: width + 35, height: height + 55 });
  }

  resetRoadmapView(): void { this.fitRoadmap(); }
  zoomRoadmapIn(): void { this.zoomRoadmap(0.84); }
  zoomRoadmapOut(): void { this.zoomRoadmap(1.2); }

  private zoomRoadmap(factor: number, anchor?: { x: number; y: number }): void {
    const box = this.roadmapViewBox();
    const center = anchor || { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const width = Math.min(7000, Math.max(440, box.width * factor));
    const height = Math.min(5000, Math.max(330, box.height * factor));
    const ratio = width / box.width;
    this.roadmapViewBox.set({
      x: center.x - (center.x - box.x) * ratio,
      y: center.y - (center.y - box.y) * ratio,
      width,
      height,
    });
  }

  onRoadmapWheel(event: WheelEvent): void {
    event.preventDefault();
    const svg = event.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const box = this.roadmapViewBox();
    const anchor = {
      x: box.x + ((event.clientX - rect.left) / rect.width) * box.width,
      y: box.y + ((event.clientY - rect.top) / rect.height) * box.height,
    };
    this.zoomRoadmap(event.deltaY < 0 ? 0.9 : 1.1, anchor);
  }

  beginRoadmapPan(event: PointerEvent): void {
    if (event.button !== 0) return;
    const svg = event.currentTarget as SVGSVGElement;
    svg.setPointerCapture(event.pointerId);
    this.roadmapPanState = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, viewBox: { ...this.roadmapViewBox() } };
  }

  moveRoadmapPan(event: PointerEvent): void {
    const pan = this.roadmapPanState;
    if (pan?.pointerId !== event.pointerId) return;
    const svg = event.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const dx = (event.clientX - pan.clientX) * pan.viewBox.width / rect.width;
    const dy = (event.clientY - pan.clientY) * pan.viewBox.height / rect.height;
    this.roadmapViewBox.set({ ...pan.viewBox, x: pan.viewBox.x - dx, y: pan.viewBox.y - dy });
  }

  endRoadmapPan(event: PointerEvent): void {
    if (this.roadmapPanState?.pointerId === event.pointerId) this.roadmapPanState = null;
  }

  selectRoadmapNode(event: Event, nodeKey: string): void {
    event.stopPropagation();
    this.selectedRoadmapNodeKey.set(nodeKey);
  }

  onRoadmapNodeKeydown(event: KeyboardEvent, nodeKey: string): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    this.selectRoadmapNode(event, nodeKey);
  }

  clearRoadmapSelection(): void { this.selectedRoadmapNodeKey.set(null); }

  nodeIsCompleted(node: ICourseNode): boolean {
    const item = this.roadmapGraphNodes().find((candidate) => candidate.node === node || candidate.node._id === node._id);
    return item ? this.studentNodeStatus(item.nodeKey) === 'COMPLETED' : false;
  }

  isCourseNodeLocked(node: ICourseNode): boolean {
    const item = this.roadmapGraphNodes().find((candidate) => candidate.node === node || candidate.node._id === node._id);
    return !!item && this.studentNodeStatus(item.nodeKey) === 'LOCKED';
  }

  selectedNodeHasCourse(): boolean {
    return !!this.selectedRoadmapNode() && this.studentCourseLinks(this.selectedRoadmapNode()!.node).length > 0;
  }

  selectedNodePrimaryCourseSlug(): string {
    const item = this.selectedRoadmapNode();
    if (!item) return '';
    const links = this.studentCourseLinks(item.node);
    const chosen = links.find((link) => link.isRequired && this.studentCourseSlug(link)) || links.find((link) => this.studentCourseSlug(link));
    return chosen ? this.studentCourseSlug(chosen) : '';
  }

  selectedRoadmapNodeCourses(): Array<{ course: ICourseRef | string; order: number; isRequired: boolean }> {
    const item = this.selectedRoadmapNode();
    return item ? this.studentCourseLinks(item.node) : [];
  }

  roadmapCourseTitle(link: { course: ICourseRef | string }): string { return this.studentCourseTitle(link); }
  roadmapCourseSlug(link: { course: ICourseRef | string }): string { return this.studentCourseSlug(link); }
  roadmapCourseId(link: { course: ICourseRef | string }): string { return this.studentCourseId(link); }

  selectedNodeDependencies(optional = false): StudentGraphEdge[] {
    const item = this.selectedRoadmapNode();
    if (!item) return [];
    return this.roadmapGraphEdges().filter((edge) => edge.toKey === item.nodeKey && edge.optional === optional);
  }

  startSelectedRoadmapNode(): void {
    const selected = this.selectedRoadmapNode();
    const pathId = this.path()?._id;
    if (!selected || !pathId) return;
    if (!this.enrollment()) {
      this.enroll();
      return;
    }
    const status = this.studentNodeStatus(selected.nodeKey);
    if (status === 'LOCKED' || status === 'SKIPPED') {
      this.toast.info('برای دسترسی، ابتدا پیش‌نیازهای اجباری این گره را تکمیل کنید.');
      return;
    }
    const courseSlug = this.selectedNodePrimaryCourseSlug();
    if (status === 'COMPLETED') {
      if (courseSlug) this.router.navigate(['/course', courseSlug]);
      return;
    }
    if (this.startingNodeKey()) return;
    this.startingNodeKey.set(selected.nodeKey);
    this.lpService.startNode(pathId, selected.nodeKey).subscribe({
      next: () => {
        this.refreshRoadmapProgress(pathId);
        this.toast.success('گره یادگیری آغاز شد؛ تکمیل آن با پیشرفت واقعی دوره همگام می‌شود.');
        if (courseSlug) this.router.navigate(['/course', courseSlug]);
        this.startingNodeKey.set(null);
      },
      error: (err: any) => {
        this.startingNodeKey.set(null);
        this.toast.error(err?.error?.message || 'شروع گره یادگیری ناموفق بود');
      },
    });
  }

  private refreshRoadmapProgress(pathId: string): void {
    this.lpService.getProgress(pathId).subscribe({
      next: (res: any) => {
        if (this.path()?._id !== pathId) return;
        const data = res?.data || {};
        const states = new Map<string, StudentNodeState>();
        for (const state of data.nodes || []) states.set(String(state.nodeKey), state);
        this.nodeProgress.set(states);
        if (data.enrollment) {
          this.enrollment.set(data.enrollment);
          const completed = new Set<string>();
          for (const item of data.enrollment.completedCourses || []) {
            const id = typeof item.course === 'string' ? item.course : item.course?._id;
            if (id) completed.add(id);
          }
          this.completedCourseIds.set(completed);
        }
      },
      error: () => this.toast.error('همگام‌سازی پیشرفت مسیر ناموفق بود'),
    });
  }

  // ═══════════════════════════════════════════
  //  Course helpers
  // ═══════════════════════════════════════════

  getCourseData(courseNode: ICourseNode): ICourseRef | null {
    if (!courseNode?.course) return null;
    return typeof courseNode.course === 'string' ? null : (courseNode.course as ICourseRef);
  }

  getCourseTitle(courseNode: ICourseNode): string {
    return (
      this.plainText(courseNode.title) ||
      this.plainText(courseNode.customTitle) ||
      this.getCourseData(courseNode)?.title ||
      'گره یادگیری'
    );
  }

  getCourseDuration(courseNode: ICourseNode): number {
    return courseNode.estimatedDuration || this.getCourseData(courseNode)?.totalDuration || 0;
  }

  getCourseLectures(courseNode: ICourseNode): number {
    const c = this.getCourseData(courseNode);
    return c?.totalLectures || c?.lessonsCount || 0;
  }

  getCourseRating(courseNode: ICourseNode): number {
    return this.getCourseData(courseNode)?.averageRating || 0;
  }

  getCourseStudents(courseNode: ICourseNode): number {
    return this.getCourseData(courseNode)?.totalStudents || 0;
  }

  getCourseHue(courseNode: ICourseNode): number {
    return this.getCourseData(courseNode)?.hue || 210;
  }

  getCourseIcon(courseNode: ICourseNode): string {
    return this.getCourseData(courseNode)?.icon || '📚';
  }

  getCourseSlug(courseNode: ICourseNode): string {
    return this.getCourseData(courseNode)?.slug || '';
  }

  getCourseThumb(courseNode: ICourseNode): string {
    return this.getCourseData(courseNode)?.thumbnail || '';
  }

  getInstructorName(courseNode: ICourseNode): string {
    return this.getCourseData(courseNode)?.instructor?.fullName || '';
  }

  isCourseCompleted(courseNode: ICourseNode): boolean {
    const graphNode = this.roadmapGraphNodes().find((item) =>
      item.node === courseNode || (courseNode._id && item.node._id === courseNode._id),
    );
    if (graphNode && this.nodeProgress().has(graphNode.nodeKey)) {
      return this.nodeProgress().get(graphNode.nodeKey)?.status === 'COMPLETED';
    }
    const required = this.studentCourseLinks(courseNode).filter((link) => link.isRequired !== false);
    return required.length > 0 && required.every((link) => this.completedCourseIds().has(this.studentCourseId(link)));
  }

  // ═══════════════════════════════════════════
  //  Stage helpers
  // ═══════════════════════════════════════════

  getStageProgress(stage: IStage): number {
    const required = (stage.courses || []).filter((cn) => cn.isRequired);
    if (required.length === 0) return 0;
    const completed = required.filter((cn) => this.isCourseCompleted(cn)).length;
    return Math.round((completed / required.length) * 100);
  }

  getStageDuration(stage: IStage): number {
    return (stage.courses || []).reduce((sum, cn) => sum + this.getCourseDuration(cn), 0);
  }

  getStageLinkedCourseCount(stage: IStage): number {
    return (stage.courses || []).reduce((sum, node) => sum + this.studentCourseLinks(node).length, 0);
  }

  isStageCompleted(stage: IStage): boolean {
    return this.getStageProgress(stage) === 100;
  }

  /** محیط دایرهٔ حلقهٔ پیشرفت (r = 15.9) */
  readonly RING_CIRCUMFERENCE = 100;

  ringOffset(progress: number): number {
    return this.RING_CIRCUMFERENCE - (this.RING_CIRCUMFERENCE * progress) / 100;
  }

  // ═══════════════════════════════════════════
  //  Suggestion card helpers
  // ═══════════════════════════════════════════

  diffMeta(diff?: string) {
    return this.difficultyMeta[diff || 'mixed'] || this.difficultyMeta['mixed'];
  }

  stagesOf(p: ILearningPath): number {
    return p?.stages?.length || 0;
  }

  coursesOf(p: ILearningPath): number {
    if (p?.totalCourses) return p.totalCourses;
    return (p?.stages || []).reduce((sum, s) => sum + (s.courses?.length || 0), 0);
  }

  stageColors(p: ILearningPath, max = 5): string[] {
    return (p?.stages || []).slice(0, max).map((s) => s.color || '#a435f0');
  }

  // ═══════════════════════════════════════════
  //  TrackBy
  // ═══════════════════════════════════════════

  trackStage = (i: number, s: IStage) => s._id || i;
  trackCourse = (i: number, c: ICourseNode) => c._id || i;
  trackPath = (i: number, p: ILearningPath) => p._id || i;
}