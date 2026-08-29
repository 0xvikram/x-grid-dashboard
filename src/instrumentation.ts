/**
 * Runs once per server start. The Edge runtime has no timers or filesystem,
 * so the scheduler is Node-only and imported lazily to keep it out of other
 * bundles.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startScheduler } = await import('./lib/scheduler');
  startScheduler();
}
