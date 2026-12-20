const projectNotificationLimit = 500;

export function appendNotifications(update, entries) {
  if (entries.length) {
    update.$push ??= {};
    update.$push.notifications = { $each: entries, $slice: -projectNotificationLimit };
  }
}

export function assignmentNotifications(previous, next, actor, members) {
  const oldIssues = new Map(previous.issues.map((issue) => [issue.id, issue]));
  const actorId = String(actor._id);
  const createdAt = new Date();
  return next.issues.flatMap((issue) => {
    if (!issue.assignee || issue.assignee === actorId || !members.has(issue.assignee)) return [];
    const old = oldIssues.get(issue.id);
    if (old?.number === issue.number && old.assignee === issue.assignee) return [];
    return [{
      issueId: issue.id, issueNumber: issue.number, recipientId: issue.assignee,
      kind: 'assignment', authorName: actor.name, createdAt,
    }];
  });
}
