export type ToolCount = {
  name: string;
  kind?: string;
  done: number;
  failed: Record<string, number>;
};

export type ToolRow = {
  name: string;
  calls: number;
  failed: number;
  share: number;
  failures: [string, number][];
};

const sum = (counts: Record<string, number>) =>
  Object.values(counts).reduce((total, count) => total + count, 0);

const mostFirst = (counts: Record<string, number>) =>
  Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

const rows = (tools: ToolCount[], name: (tool: ToolCount) => string): ToolRow[] => {
  const total = tools.reduce((calls, tool) => calls + tool.done + sum(tool.failed), 0);
  const byName = new Map<string, { calls: number; failed: Record<string, number> }>();
  for (const tool of tools) {
    const row = byName.get(name(tool)) ?? { calls: 0, failed: {} };
    row.calls += tool.done + sum(tool.failed);
    for (const [reason, count] of Object.entries(tool.failed)) {
      row.failed[reason] = (row.failed[reason] ?? 0) + count;
    }
    byName.set(name(tool), row);
  }
  return [...byName]
    .map(([name, row]) => ({
      name,
      calls: row.calls,
      failed: sum(row.failed),
      share: row.calls / total,
      failures: mostFirst(row.failed),
    }))
    .sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name));
};

export const toolRows = (tools: ToolCount[]) => rows(tools, (tool) => tool.name);

export const kindRows = (tools: ToolCount[]) =>
  rows(
    tools.filter((tool) => tool.kind !== undefined),
    (tool) => `${tool.name} · ${tool.kind}`,
  );

export const failureRows = (failed: Record<string, number>, done: number) => {
  const total = done + sum(failed);
  return mostFirst(failed).map(([reason, count]) => ({ reason, count, share: count / total }));
};
