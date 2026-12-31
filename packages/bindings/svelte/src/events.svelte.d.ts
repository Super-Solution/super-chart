import type { ChartWorkspace, WorkspaceEvents } from '@supersolutions/super-chart-web'

export function useWorkspaceEvent<K extends keyof WorkspaceEvents> (workspace: () => ChartWorkspace | null | undefined, type: K, listener: (event: WorkspaceEvents[K]) => void): void
