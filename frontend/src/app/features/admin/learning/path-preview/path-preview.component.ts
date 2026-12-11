import { Component, inject, ChangeDetectionStrategy, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { ICourseNode, IRelatedPathCourse, IStage, LearningNodeType } from '../../../../services/learning-path.service';
import { DurationPipe } from '../../../../shared/pipes/duration.pipe';
import { FaNumPipe } from '../../../../shared/pipes/fa-num.pipe';
import { MarkdownPipe } from '../../../../shared/pipes/markdown.pipe';

export interface PathPreviewData {
  title: string;
  subtitle?: string;
  shortDescription?: string;
  description?: string;
  icon?: string;
  coverImage?: string;
  difficulty?: 'beginner' | 'intermediate' | 'advanced' | 'mixed';
  tags?: string[];
  stages?: IStage[];

  // فیلدهای جدید برای هماهنگی با ظاهر React
  targetAudience?: string[];
  learningOutcomes?: string[];
  hasCertificate?: boolean;
  certificateTitle?: string;
}

@Component({
  selector: 'app-path-preview',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatIconModule, DurationPipe, FaNumPipe, MarkdownPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './path-preview.component.html',
  styleUrls: ['./path-preview.component.scss'],
})
export class PathPreviewComponent {
  readonly dialogRef = inject(MatDialogRef<PathPreviewComponent>);
  readonly data: PathPreviewData = inject(MAT_DIALOG_DATA);

  // Computed statistics
  readonly totalNodes = computed(() =>
    (this.data.stages || []).reduce((sum, stage) => sum + (stage.courses?.length || 0), 0),
  );

  readonly totalCourses = computed(() =>
    (this.data.stages || []).reduce(
      (sum, stage) => sum + (stage.courses || []).reduce((count, node) => count + this.nodeCourseLinks(node).length, 0),
      0,
    ),
  );

  readonly totalDuration = computed(() =>
    (this.data.stages || []).reduce(
      (sum, stage) => sum + (stage.courses || []).reduce((minutes, node) => minutes + this.getCourseDuration(node), 0),
      0,
    ),
  );

  // Difficulty mapping matching React's DIFFICULTY_META
  readonly difficultyMeta: Record<string, { label: string; color: string; bg: string }> = {
    beginner: { label: 'مبتدی', color: '#4e9f3d', bg: '#e7f2e2' },
    intermediate: { label: 'متوسط', color: '#dd9a28', bg: '#f8eeda' },
    advanced: { label: 'پیشرفته', color: '#d94f6a', bg: '#fae6ea' },
    mixed: { label: 'ترکیبی', color: '#6c5ce7', bg: '#eae7fb' },
  };

  get currentDifficulty() {
    const diff = this.data.difficulty || 'mixed';
    return this.difficultyMeta[diff];
  }

  // Helpers for the read-only roadmap preview
  nodeCourseLinks(node: ICourseNode): IRelatedPathCourse[] {
    if (node.relatedCourses?.length) return node.relatedCourses;
    return node.course ? [{ course: node.course, order: 0, isRequired: true }] : [];
  }

  linkedCourseTitle(link: IRelatedPathCourse): string {
    return typeof link.course === 'object' ? link.course?.title || 'دوره آموزشی' : 'دوره آموزشی';
  }

  private primaryCourse(node: ICourseNode) {
    const link = this.nodeCourseLinks(node)[0];
    return link && typeof link.course === 'object' ? link.course : null;
  }

  getCourseTitle(node: ICourseNode): string {
    return String(node.title || node.customTitle || this.primaryCourse(node)?.title || 'گره یادگیری جدید');
  }

  nodeTypeLabel(type?: LearningNodeType): string {
    const labels: Record<LearningNodeType, string> = {
      FUNDAMENTAL: 'پایه', SKILL: 'مهارت', TOPIC: 'موضوع', PROJECT: 'پروژه',
      MILESTONE: 'نقطه عطف', OPTIONAL: 'اختیاری', SPECIALIZATION: 'تخصص',
    };
    return labels[type || 'SKILL'];
  }

  getCourseDuration(node: ICourseNode): number {
    return node.estimatedDuration || this.primaryCourse(node)?.totalDuration || 0;
  }

  getCourseLectures(node: ICourseNode): number {
    const course = this.primaryCourse(node);
    return course?.lectures || course?.totalLectures || 0;
  }

  getCourseRating(node: ICourseNode): number {
    const course = this.primaryCourse(node);
    return course?.averageRating || course?.rating || 0;
  }

  getCourseHue(node: ICourseNode): number {
    return this.primaryCourse(node)?.hue || 210;
  }

  getCourseIcon(node: ICourseNode): string {
    return this.primaryCourse(node)?.icon || '📚';
  }

  close(): void {
    this.dialogRef.close();
  }
}
