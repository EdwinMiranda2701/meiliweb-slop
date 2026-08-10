import match from 'match-operator'
import { type EnqueuedTask, MeilisearchRequestTimeOutError, type Task } from 'meilisearch'
import { useMeiliClient } from '~/composables/index'

export type EnqueuedTaskLike = { taskUid: number }
type EnqueuedTaskPromise<T extends EnqueuedTaskLike> = () => Promise<T>
type ProcessTaskOptions<T extends EnqueuedTaskLike> = {
  timeOutMs: number
  onSuccess: (task: Task) => void
  onCanceled: (task: Task) => void
  onFailure: (task: Task) => void
  onTimeout: (e: MeilisearchRequestTimeOutError, enqueuedTask: T) => void
  onMonitorError?: (error: unknown, enqueuedTask: T) => void
}

export class TaskError extends Error {
  constructor(
    message: string,
    public code: string,
    public type: string,
    public link: string,
  ) {
    super(message)
  }
}

const DEFAULT_OPTIONS = {
  timeOutMs: 3600 * 1000,
  onSuccess: () => {},
  onCanceled: () => {},
  onFailure: () => {},
  onTimeout: () => {},
}

export const useTask = () => {
  const meili = useMeiliClient()
  return async <T extends EnqueuedTaskLike = EnqueuedTask>(
    enqueue: EnqueuedTaskPromise<T>,
    options: Partial<ProcessTaskOptions<T>> = DEFAULT_OPTIONS,
  ): Promise<Task | T> => {
    const { timeOutMs, onSuccess, onCanceled, onFailure, onTimeout, onMonitorError } = {
      ...DEFAULT_OPTIONS,
      ...options,
    }
    const enqueuedTask = await enqueue()
    let task: Task
    try {
      task = await meili.tasks.waitForTask(enqueuedTask.taskUid, {
        timeout: timeOutMs,
      })
    } catch (e) {
      if (e instanceof MeilisearchRequestTimeOutError) {
        onTimeout(e, enqueuedTask)
        return enqueuedTask
      }
      if (onMonitorError) {
        onMonitorError(e, enqueuedTask)
        return enqueuedTask
      }
      throw e
    }
    if (task.error) {
      task.error = new TaskError(task.error.message, task.error.code, task.error.type, task.error.link)
    }
    match(task.status, [
      ['succeeded', () => onSuccess(task)],
      ['canceled', () => onCanceled(task)],
      ['failed', () => onFailure(task)],
      [match.default, () => console.debug('Unhandled match for task', task)],
    ])
    return task
  }
}
