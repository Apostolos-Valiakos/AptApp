// What a row of PhoneItemList shows, and the actions in its ⋯ sheet.
export type PhoneRow = { title: string; subtitle?: string; aside?: string; asideTone?: "ok" | "warn" | "bad" | "mute"; icon?: string; dim?: boolean };
export type PhoneAction<T> = { label: string; icon: string; run: (item: T) => unknown; danger?: boolean };
