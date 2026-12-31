/**
 * Subscribe to a workspace event: `useWorkspaceEvent(() => workspace, 'loadResult', listener)`. Call it while a
 * component is set up; it follows the workspace and ends with the component.
 */
export function useWorkspaceEvent(workspace, type, listener) {
  $effect(() => workspace()?.on(type, (event) => listener(event)));
}
