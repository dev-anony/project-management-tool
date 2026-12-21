import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  projectId: { type: String, required: true },
  name: { type: String, required: true, trim: true, maxlength: 40 },
  normalizedName: { type: String, required: true },
  query: { type: String, default: '', maxlength: 120 },
  filters: {
    type: { type: String, enum: ['', 'Story', 'Task', 'Bug'], default: '' },
    priority: { type: String, enum: ['', 'High', 'Medium', 'Low'], default: '' },
    assignee: { type: String, default: '' },
  },
  view: { type: String, enum: ['Board', 'List', 'Insights'], required: true },
  boardScope: { type: String, enum: ['all', 'active'], default: 'all' },
}, { timestamps: true });

schema.index({ userId: 1, projectId: 1, normalizedName: 1 }, { unique: true });

export default mongoose.model('SavedView', schema);
