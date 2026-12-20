import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  projectId: { type: String, required: true, index: true },
  issueId: { type: String, required: true },
  issueNumber: { type: Number, required: true },
  fileId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  name: { type: String, required: true, maxlength: 160 },
  size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
  uploadedBy: { type: String, required: true },
}, { timestamps: true });

schema.index({ projectId: 1, issueId: 1, issueNumber: 1 });

export default mongoose.model('IssueAttachment', schema);
