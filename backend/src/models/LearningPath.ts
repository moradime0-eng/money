// backend/src/models/LearningPath.ts

import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import { tenantPlugin } from '../plugins/tenantPlugin';

export interface IRelatedPathCourse {
  course: Types.ObjectId;
  order: number;
  isRequired: boolean;
}

/** A roadmap node is embedded in its stage; the legacy `course` field remains the primary course link. */
export interface ICourseNode {
  _id?: Types.ObjectId;
  nodeKey: string;
  nodeType: 'FUNDAMENTAL' | 'SKILL' | 'TOPIC' | 'PROJECT' | 'MILESTONE' | 'OPTIONAL' | 'SPECIALIZATION';
  title?: string;
  slug?: string;
  description?: string;
  course?: Types.ObjectId;
  relatedCourses: IRelatedPathCourse[];
  order: number;
  isRequired: boolean;
  prerequisites: string[];
  optionalPrerequisites: string[];
  estimatedDuration: number;
  difficulty?: 'beginner' | 'intermediate' | 'advanced';
  learningObjectives: string[];
  externalResources: { title: string; url: string; kind?: string }[];
  practicalAssignments: string[];
  completionCriteria: string[];
  isPublished: boolean;
  requiresCourse: boolean;
  branchKey?: string;
  position: { x: number; y: number };
  customTitle?: string;
  customDescription?: string;
}

export interface IStage {
  _id?: Types.ObjectId;
  title: string;
  description?: string;
  icon: string;
  color: string;
  order: number;
  branchKey?: string;
  branchTitle?: string;
  courses: ICourseNode[];
  milestone?: {
    title: string;
    description: string;
    badge?: string;
  };
}

export interface ILearningPathSnapshot {
  title: string;
  slug: string;
  subtitle?: string;
  description: string;
  shortDescription: string;
  coverImage?: string;
  thumbnail?: string;
  icon?: string;
  stages: IStage[];
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'mixed';
  category?: Types.ObjectId;
  tags: string[];
  targetAudience: string[];
  requiredKnowledge: string[];
  learningOutcomes: string[];
  estimatedTotalDuration: number;
  totalCourses: number;
  hasCertificate: boolean;
  certificateTitle?: string;
  isFeatured: boolean;
  displayOrder: number;
}

export interface ILearningPath extends Document {
  _id: Types.ObjectId;
  title: string;
  slug: string;
  subtitle?: string;
  description: string;
  shortDescription: string;
  coverImage?: string;
  thumbnail?: string;
  icon?: string;
  stages: IStage[];
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'mixed';
  category?: Types.ObjectId;
  tags: string[];
  targetAudience: string[];
  requiredKnowledge: string[];
  learningOutcomes: string[];
  estimatedTotalDuration: number;
  totalCourses: number;
  revision: number;
  publishedVersion: number;
  publishedSnapshot?: ILearningPathSnapshot;
  status: 'draft' | 'published' | 'archived';
  publishedAt?: Date;
  enrolledStudents: number;
  completionRate: number;
  averageRating: number;
  totalRatings: number;
  hasCertificate: boolean;
  certificateTitle?: string;
  isFeatured: boolean;
  displayOrder: number;
  createdBy: Types.ObjectId;
  tenant?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const RelatedPathCourseSchema = new Schema<IRelatedPathCourse>(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    order: { type: Number, default: 0, min: 0 },
    isRequired: { type: Boolean, default: true },
  },
  { _id: false },
);

const ExternalResourceSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    url: { type: String, required: true, trim: true, maxlength: 2048 },
    kind: { type: String, trim: true, maxlength: 40 },
  },
  { _id: false },
);

const CourseNodeSchema = new Schema<ICourseNode>(
  {
    nodeKey: {
      type: String,
      required: true,
      default: () => `node_${new Types.ObjectId().toHexString()}`,
      trim: true,
      maxlength: 100,
    },
    nodeType: {
      type: String,
      enum: ['FUNDAMENTAL', 'SKILL', 'TOPIC', 'PROJECT', 'MILESTONE', 'OPTIONAL', 'SPECIALIZATION'],
      default: 'SKILL',
    },
    title: { type: String, trim: true, maxlength: 200 },
    slug: { type: String, trim: true, lowercase: true, maxlength: 120 },
    description: { type: String, maxlength: 5000 },
    // Legacy single-course association retained for clients and data written before graph support.
    course: { type: Schema.Types.ObjectId, ref: 'Course' },
    relatedCourses: { type: [RelatedPathCourseSchema], default: [] },
    order: { type: Number, required: true, default: 0, min: 0 },
    isRequired: { type: Boolean, default: true },
    prerequisites: { type: [String], default: [] },
    optionalPrerequisites: { type: [String], default: [] },
    estimatedDuration: { type: Number, default: 0, min: 0, max: 31536000 },
    difficulty: { type: String, enum: ['beginner', 'intermediate', 'advanced'] },
    learningObjectives: { type: [String], default: [] },
    externalResources: { type: [ExternalResourceSchema], default: [] },
    practicalAssignments: { type: [String], default: [] },
    completionCriteria: { type: [String], default: [] },
    isPublished: { type: Boolean, default: true },
    requiresCourse: { type: Boolean, default: false },
    branchKey: { type: String, trim: true, maxlength: 80 },
    position: {
      x: { type: Number, default: 0, min: 0, max: 10000 },
      y: { type: Number, default: 0, min: 0, max: 10000 },
    },
    customTitle: { type: String, trim: true, maxlength: 200 },
    customDescription: { type: String, maxlength: 5000 },
  },
  { _id: true },
);

const StageSchema = new Schema<IStage>(
  {
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, maxlength: 10000 },
    icon: { type: String, default: '📚' },
    color: { type: String, default: '#a435f0' },
    order: { type: Number, required: true },
    branchKey: { type: String, trim: true, maxlength: 80 },
    branchTitle: { type: String, trim: true, maxlength: 100 },
    courses: { type: [CourseNodeSchema], default: [] },
    milestone: { title: String, description: String, badge: String },
  },
  { _id: true },
);

const LearningPathSchema = new Schema<ILearningPath>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, lowercase: true },
    subtitle: { type: String, maxlength: 300 },
    description: { type: String },
    shortDescription: { type: String, maxlength: 1000 }, // Increased to allow HTML tags; plain text limit enforced by express-validator (300 chars)
    coverImage: String,
    thumbnail: String,
    icon: { type: String, default: '🛤️' },
    stages: { type: [StageSchema], default: [] },
    difficulty: {
      type: String,
      enum: ['beginner', 'intermediate', 'advanced', 'mixed'],
      default: 'mixed',
    },
    category: { type: Schema.Types.ObjectId, ref: 'Category' },
    tags: [{ type: String, trim: true }],
    targetAudience: [{ type: String, trim: true }],
    requiredKnowledge: [{ type: String, trim: true }],
    learningOutcomes: [{ type: String, trim: true }],
    estimatedTotalDuration: { type: Number, default: 0 },
    totalCourses: { type: Number, default: 0 },
    revision: { type: Number, default: 0, min: 0 },
    publishedVersion: { type: Number, default: 0, min: 0 },
    // Fast atomic read model for public pages; immutable history lives in LearningPathVersion.
    publishedSnapshot: { type: Schema.Types.Mixed, default: undefined },
    status: {
      type: String,
      enum: ['draft', 'published', 'archived'],
      default: 'draft',
    },
    publishedAt: Date,
    enrolledStudents: { type: Number, default: 0 },
    completionRate: { type: Number, default: 0 },
    averageRating: { type: Number, default: 0 },
    totalRatings: { type: Number, default: 0 },
    hasCertificate: { type: Boolean, default: false },
    certificateTitle: String,
    isFeatured: { type: Boolean, default: false },
    displayOrder: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', index: true },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

// ─── Indexes ───
LearningPathSchema.index({ slug: 1 }, { unique: true, sparse: true });
LearningPathSchema.index({ status: 1, isFeatured: -1 });
LearningPathSchema.index({ status: 1, displayOrder: 1, createdAt: -1 });
LearningPathSchema.index({ category: 1 });
LearningPathSchema.index({ createdBy: 1 });

// ─── Helper: Generate stable slug ───
function buildSlug(title: string): string {
  const base = (title || 'learning-path')
    .trim()
    .toLowerCase()
    .replace(/[^\u0600-\u06FF\u0750-\u077Fa-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  const randomStr = Math.random().toString(36).substring(2, 7);
  return `${base || 'path'}-${Date.now().toString(36)}-${randomStr}`;
}

// ─── Helper: Recalculate totals from stages ───
function recalculateTotals(doc: any): void {
  if (!Array.isArray(doc.stages)) {
    doc.totalCourses = 0;
    doc.estimatedTotalDuration = 0;
    return;
  }
  let totalD = 0;
  const linkedCourseIds = new Set<string>();
  doc.stages.forEach((stage: any) => {
    if (!Array.isArray(stage.courses)) return;
    stage.courses.forEach((node: any) => {
      const primary = node.course?._id || node.course;
      if (primary) linkedCourseIds.add(String(primary));
      for (const link of node.relatedCourses || []) {
        const course = link.course?._id || link.course;
        if (course) linkedCourseIds.add(String(course));
      }
      totalD += Number(node.estimatedDuration) || 0;
    });
  });
  doc.totalCourses = linkedCourseIds.size;
  doc.estimatedTotalDuration = totalD;
}

// ─── Pre-save Hook ───
// ✅ FIX #35: Only generate slug on creation, never regenerate on title change
// ✅ FIX #35: Always recalculate totals (not just when stages modified)
LearningPathSchema.pre('save', function (next) {
  try {
    if (!this.slug) {
      this.slug = buildSlug(this.title);
    }

    // Always recalculate — safer than conditional
    recalculateTotals(this);

    if (this.isModified('status') && this.status === 'published' && !this.publishedAt) {
      this.publishedAt = new Date();
    }

    next();
  } catch (err: any) {
    console.error('❌ [LearningPath pre-save] Error:', err.message);
    next(err);
  }
});

// ─── Pre-findOneAndUpdate Hook ───
// ✅ FIX #35: Recalculate totals when using findByIdAndUpdate
LearningPathSchema.pre('findOneAndUpdate', function (next) {
  try {
    const update: any = this.getUpdate() || {};
    const $set = update.$set || update;

    if (Array.isArray($set.stages)) {
      const courseIds = new Set<string>();
      let totalDuration = 0;
      $set.stages.forEach((stage: any) => {
        for (const node of Array.isArray(stage.courses) ? stage.courses : []) {
          const primary = node.course?._id || node.course;
          if (primary) courseIds.add(String(primary));
          for (const link of node.relatedCourses || []) {
            const course = link.course?._id || link.course;
            if (course) courseIds.add(String(course));
          }
          totalDuration += Number(node.estimatedDuration) || 0;
        }
      });
      const target = update.$set || update;
      target.totalCourses = courseIds.size;
      target.estimatedTotalDuration = totalDuration;
      this.setUpdate(update);
    }

    next();
  } catch (err: any) {
    console.error('❌ [LearningPath pre-findOneAndUpdate] Error:', err.message);
    next(err);
  }
});

LearningPathSchema.plugin(tenantPlugin);

const LearningPath: Model<ILearningPath> = mongoose.model<ILearningPath>(
  'LearningPath',
  LearningPathSchema,
);
export default LearningPath;