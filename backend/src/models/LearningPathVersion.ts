import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { tenantPlugin } from '../plugins/tenantPlugin';

export interface ILearningPathVersion extends Document {
  _id: Types.ObjectId;
  learningPath: Types.ObjectId;
  version: number;
  revision: number;
  snapshot: Record<string, unknown>;
  publishedBy: Types.ObjectId;
  publishedAt: Date;
  releaseNotes?: string;
  tenant?: Types.ObjectId;
}

const LearningPathVersionSchema = new Schema<ILearningPathVersion>(
  {
    learningPath: { type: Schema.Types.ObjectId, ref: 'LearningPath', required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    revision: { type: Number, required: true, min: 0 },
    // Immutable JSON snapshot; public reads use the matching atomic copy on LearningPath.
    snapshot: { type: Schema.Types.Mixed, required: true },
    publishedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    publishedAt: { type: Date, default: Date.now, required: true },
    releaseNotes: { type: String, maxlength: 1000 },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', index: true },
  },
  { timestamps: true },
);

LearningPathVersionSchema.index({ learningPath: 1, version: 1 }, { unique: true });
LearningPathVersionSchema.index({ learningPath: 1, publishedAt: -1 });
LearningPathVersionSchema.plugin(tenantPlugin);

const LearningPathVersion: Model<ILearningPathVersion> =
  mongoose.models.LearningPathVersion ||
  mongoose.model<ILearningPathVersion>('LearningPathVersion', LearningPathVersionSchema);
export default LearningPathVersion;
