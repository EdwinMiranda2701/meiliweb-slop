import IndexNamePromptModal from '~/components/settings/IndexNamePromptModal.vue'
import IndexSwapPromptModal from '~/components/settings/IndexSwapPromptModal.vue'
import { useMeiliClient } from '~/composables/useMeiliClient'
import { useTask } from '~/composables/useTask'
import { TOAST_FAILURE, TOAST_PLEASEWAIT, TOAST_SUCCESS, usePromisifiedDialogs, useToasts } from '~/stores'

type RenameIndexOptions = {
  newIndexUid?: string
  onStart: (newIndexUid: string) => void
}

type DuplicateIndexOptions = RenameIndexOptions

const DEFAULT_DUPLICATE_INDEX_OPTIONS: DuplicateIndexOptions = {
  onStart: () => {},
}

type SwapIndexOptions = {
  targetIndexUid?: string
  onStart: (targetIndexUid: string) => void
}

const DEFAULT_SWAP_INDEX_OPTIONS: SwapIndexOptions = {
  onStart: () => {},
}

export const useIndexOperations = () => {
  const meili = useMeiliClient()
  const { openDialog } = usePromisifiedDialogs()
  const { createToast } = useToasts()
  const processTask = useTask()

  const duplicateIndex = async (indexUid: string, options: Partial<DuplicateIndexOptions> = {}): Promise<string> => {
    let { onStart, newIndexUid } = {
      ...DEFAULT_DUPLICATE_INDEX_OPTIONS,
      ...options,
    }
    const index = await meili.getIndex(indexUid)
    const duplicateIndexUid =
      newIndexUid ??
      (await openDialog(IndexNamePromptModal, {
        indexUid: `${indexUid}-copy`,
      }))
    newIndexUid = duplicateIndexUid as string
    onStart(newIndexUid)
    const toast = createToast({
      ...TOAST_PLEASEWAIT(),
      title: `Copying ${indexUid} to ${newIndexUid}`,
    })

    let taskOptions = {
      onCanceled: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task was canceled.',
        }),
      onFailure: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task failed.',
        }),
    }

    let task = await processTask(
      async () =>
        meili.createIndex(newIndexUid, {
          primaryKey: await index.fetchPrimaryKey(),
        }),
      taskOptions,
    )
    if (task.status === 'failed') {
      throw new Error('Failed to duplicate index')
    }

    const newIndex = await meili.getIndex(newIndexUid)
    task = await processTask(async () => newIndex.updateSettings(await index.getSettings()))
    if (task.status === 'failed') {
      throw new Error('Failed to duplicate index')
    }

    const taskUids: number[] = []
    await processIteratorByChunks(
      exportDocuments(meili, indexUid, { limit: 5000 }),
      async (documents: any[]) => {
        const { taskUid } = await newIndex.addDocuments(documents)
        taskUids.push(taskUid)
      },
      5000,
    )

    await meili.tasks.waitForTasks(taskUids, {
      timeout: 1000 * 60 * 5 * taskUids.length,
    })

    toast.update({ ...TOAST_SUCCESS() })

    return newIndexUid
  }

  const renameIndex = async (indexUid: string, options: Partial<RenameIndexOptions> = {}): Promise<string> => {
    let { onStart, newIndexUid } = {
      ...DEFAULT_DUPLICATE_INDEX_OPTIONS,
      ...options,
    }
    const index = await meili.getIndex(indexUid)
    const renamedIndexUid =
      newIndexUid ??
      (await openDialog(IndexNamePromptModal, {
        indexUid: `${indexUid}-new`,
      }))
    newIndexUid = renamedIndexUid as string
    onStart(newIndexUid)
    const toast = createToast({
      ...TOAST_PLEASEWAIT(),
      title: `Renaming ${indexUid} to ${newIndexUid}`,
    })

    let taskOptions = {
      onCanceled: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task was canceled.',
        }),
      onFailure: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task failed.',
        }),
    }

    let task = await processTask(
      async () =>
        meili.createIndex(newIndexUid, {
          primaryKey: await index.fetchPrimaryKey(),
        }),
      taskOptions,
    )
    if (task.status === 'failed') {
      throw new Error('Failed to rename index')
    }

    task = await processTask(
      () => meili.swapIndexes([{ indexes: [indexUid, newIndexUid], rename: false }]),
      taskOptions,
    )
    if (task.status === 'failed') {
      throw new Error('Failed to rename index')
    }

    task = await processTask(() => meili.deleteIndex(indexUid), taskOptions)
    if (task.status === 'failed') {
      throw new Error('Failed to rename index')
    }

    toast.update({ ...TOAST_SUCCESS() })

    return newIndexUid
  }

  const swapIndex = async (indexUid: string, options: Partial<SwapIndexOptions> = {}): Promise<string> => {
    let { onStart, targetIndexUid } = {
      ...DEFAULT_SWAP_INDEX_OPTIONS,
      ...options,
    }

    if (undefined === targetIndexUid) {
      targetIndexUid = (await openDialog(IndexSwapPromptModal, { indexUid })) as string
    }
    if (!targetIndexUid || targetIndexUid === indexUid) {
      throw new Error('Choose a different index to swap with')
    }

    onStart(targetIndexUid)
    const toast = createToast({
      ...TOAST_PLEASEWAIT(),
      title: `Swapping ${indexUid} with ${targetIndexUid}`,
    })
    const task = await processTask(() => meili.swapIndexes([{ indexes: [indexUid, targetIndexUid], rename: false }]), {
      onCanceled: () => toast.update({ ...TOAST_FAILURE(), text: 'Task was canceled.' }),
      onFailure: () => toast.update({ ...TOAST_FAILURE(), text: 'Task failed.' }),
      onTimeout: (_error, enqueuedTask) =>
        toast.update({
          ...TOAST_FAILURE(),
          text: `Swap task ${enqueuedTask.taskUid} did not finish before the monitoring timeout.`,
        }),
      onMonitorError: (_error, enqueuedTask) =>
        toast.update({
          ...TOAST_FAILURE(),
          text: `The swap was enqueued as task ${enqueuedTask.taskUid}, but this key cannot monitor it.`,
        }),
    })
    if ('succeeded' !== task.status) {
      throw new Error(`Swap task did not succeed (${task.status})`)
    }

    toast.update({ ...TOAST_SUCCESS() })
    return targetIndexUid
  }

  return { duplicateIndex, renameIndex, swapIndex }
}
