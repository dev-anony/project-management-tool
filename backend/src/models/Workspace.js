import mongoose from 'mongoose';

const { Schema } = mongoose;
const subdocument = { _id: false, strict: 'throw' };
const identifier = { type: String, required: true, match: /^[a-zA-Z0-9-]{1,64}$/ };
const positiveInteger = { type: Number, required: true, min: 1, validate: Number.isSafeInteger };

const columnSchema = new Schema({
  id: identifier,
  name: { type: String, required: true, trim: true, maxlength: 42 },
  tone: { type: String, required: true, enum: ['neutral', 'blue', 'violet', 'green', 'amber'] },
}, subdocument);

const checklistItemSchema = new Schema({
  id: identifier,
  text: { type: String, required: true, trim: true, maxlength: 140 },
  done: { type: Boolean, required: true },
}, subdocument);

const issueSchema = new Schema({
  id: identifier,
  number: positiveInteger,
  columnId: identifier,
  title: { type: String, required: true, trim: true, maxlength: 140 },
  parentId: { type: String, default: '', match: /^(?:[a-zA-Z0-9-]{1,64})?$/ },
  checklist: { type: [checklistItemSchema], default: [], castNonArrays: false },
  description: { type: String, default: '', maxlength: 3000 },
  type: { type: String, required: true, enum: ['Story', 'Task', 'Bug'] },
  priority: { type: String, required: true, enum: ['High', 'Medium', 'Low'] },
  assignee: { type: String, default: '', match: /^(?:[a-f0-9]{24}|maya|jordan|sara|alex)?$/ },
  label: { type: String, default: '', trim: true, maxlength: 30 },
  dueDate: { type: String, default: '', validate: (value) => {
    if (value === '') return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  } },
}, subdocument);

issueSchema.path('checklist').validate((items) => items.length <= 50 && new Set(items.map((item) => item.id)).size === items.length,
  'An issue can have at most 50 unique checklist items.');

export const projectBackgrounds = ['auto', 'blue', 'mint', 'violet', 'amber', 'rose'];

const boardSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 42 },
  background: { type: String, enum: projectBackgrounds, default: 'auto', required: true },
  nextIssue: positiveInteger,
  columns: { type: [columnSchema], castNonArrays: false },
  issues: { type: [issueSchema], required: true, default: undefined, castNonArrays: false },
}, subdocument);

boardSchema.path('columns').validate((columns) => (
  columns.length > 0 && columns.every(Boolean)
  && new Set(columns.map((column) => column.id)).size === columns.length
  && new Set(columns.map((column) => column.name?.toLowerCase())).size === columns.length
), 'Columns must have unique IDs and names.');

boardSchema.path('issues').validate(function (issues) {
  const columnIds = new Set(this.columns?.filter(Boolean).map((column) => column.id));
  const byId = new Map(issues.filter(Boolean).map((issue) => [issue.id, issue]));
  return issues.every((issue) => issue && columnIds.has(issue.columnId) && issue.number < this.nextIssue)
    && issues.every((issue) => !issue.parentId || (byId.has(issue.parentId) && !byId.get(issue.parentId).parentId))
    && new Set(issues.map((issue) => issue.id)).size === issues.length
    && new Set(issues.map((issue) => issue.number)).size === issues.length;
}, 'Issues must have unique IDs and numbers, and belong to an existing column.');

export const projectRoles = ['admin', 'member', 'viewer'];
export const primaryProjectId = 'studio';
export const projectKeyPattern = /^[A-Z][A-Z0-9]{1,7}$/;

const issueRecord = {
  issueId: identifier,
  issueNumber: positiveInteger,
  authorName: { type: String, required: true },
  createdAt: { type: Date, required: true },
};
const issueComment = new Schema({
  ...issueRecord,
  body: { type: String, required: true, maxlength: 2000 },
  mentions: [{ _id: false, userId: Schema.Types.ObjectId, name: String }],
});
const issueActivity = new Schema({
  ...issueRecord,
  changes: [{ _id: false, field: String, from: String, to: String }],
});
const notification = new Schema({
  ...issueRecord,
  recipientId: { type: Schema.Types.ObjectId, required: true },
  kind: { type: String, required: true, enum: ['assignment', 'mention'] },
  readAt: { type: Date, default: null },
});

const workspaceSchema = new Schema({
  _id: String,
  key: { type: String, match: projectKeyPattern, unique: true, sparse: true },
  archivedAt: { type: Date, default: null },
  revision: positiveInteger,
  workspace: { type: boardSchema, required: true },
  commentRevision: { type: Number, default: 0 },
  issueComments: { type: [issueComment], select: false },
  issueActivity: { type: [issueActivity], select: false },
  notifications: { type: [notification], select: false },
  members: [{ _id: false, userId: { type: Schema.Types.ObjectId, required: true }, role: { type: String, enum: projectRoles, required: true } }],
  invites: [{
    _id: false,
    userId: { type: Schema.Types.ObjectId, required: true },
    email: { type: String, required: true },
    role: { type: String, enum: projectRoles, required: true },
    digest: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  }],
}, { timestamps: true });

workspaceSchema.index({ 'members.userId': 1 });
workspaceSchema.index({ 'invites.digest': 1 }, { sparse: true });

export default mongoose.model('Workspace', workspaceSchema);
