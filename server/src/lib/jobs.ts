type JobHandler = () => Promise<void>;

const timers: NodeJS.Timeout[] = [];

/** Enqueues an immediate background task without blocking HTTP response. */
export function enqueueBackgroundJob(name: string, handler: JobHandler): void {
  setImmediate(async () => {
    try {
      await handler();
    } catch (err) {
      console.error(`[job:${name}] failed:`, (err as Error).message);
    }
  });
}

/** Schedules a recurring job in-process (replaceable by BullMQ worker in scale). */
export function scheduleRecurringJob(name: string, intervalMs: number, handler: JobHandler): void {
  const timer = setInterval(async () => {
    try {
      await handler();
    } catch (err) {
      console.error(`[cron:${name}] failed:`, (err as Error).message);
    }
  }, intervalMs);
  timer.unref();
  timers.push(timer);
}
