export const formatMessage = (message: string, values: Record<string, string | number | boolean | null | undefined>) =>
  message.replaceAll(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
