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

const issueSchema = new Schema({
  id: identifier,
  number: positiveInteger,
  columnId: identifier,
  title: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, default: '', maxlength: 3000 },
  type: { type: String, required: true, enum: ['Story', 'Task', 'Bug'] },
  priority: { type: String, required: true, enum: ['High', 'Medium', 'Low'] },
  assignee: { type: String, default: '', enum: ['', 'maya', 'jordan', 'sara', 'alex'] },
  label: { type: String, default: '', trim: true, maxlength: 30 },
  dueDate: { type: String, default: '', validate: (value) => {
    if (value === '') return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  } },
}, subdocument);

const boardSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 42 },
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
  return issues.every((issue) => issue && columnIds.has(issue.columnId) && issue.number < this.nextIssue)
    && new Set(issues.map((issue) => issue.id)).size === issues.length
    && new Set(issues.map((issue) => issue.number)).size === issues.length;
}, 'Issues must have unique IDs and numbers, and belong to an existing column.');

const workspaceSchema = new Schema({
  _id: String,
  revision: positiveInteger,
  workspace: { type: boardSchema, required: true },
}, { timestamps: true });

export default mongoose.model('Workspace', workspaceSchema);
