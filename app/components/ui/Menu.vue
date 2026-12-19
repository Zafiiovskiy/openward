<script setup lang="ts">
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import { ChevronDown, Ellipsis } from 'lucide-vue-next'

import type { MenuItem } from '~/utils/menu'

/**
 * A list of actions behind one button: "…" for row menus, or a text button (`text`) such as
 * "Змінити статус". Destructive items are red and confirmed by the caller with useConfirm.
 */
defineProps<{ label: string; items: MenuItem[]; text?: string }>()
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      v-if="text"
      :aria-label="label"
      class="relative z-10 inline-flex h-12 items-center gap-2 rounded-lg border border-line-strong bg-paper px-4 font-semibold hover:bg-sheet"
    >
      {{ text }}<ChevronDown :size="18" :stroke-width="1.75" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuTrigger v-else :aria-label="label" class="relative z-10 grid size-10 place-items-center rounded-lg text-muted hover:bg-sheet hover:text-ink">
      <Ellipsis :size="20" :stroke-width="1.75" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="end" :side-offset="4" class="z-50 min-w-56 rounded-xl border border-line bg-paper p-1.5 shadow-sheet">
        <DropdownMenuItem
          v-for="item in items"
          :key="item.label"
          class="flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-[15px] font-medium outline-none data-[highlighted]:bg-sheet"
          :class="item.danger && 'text-danger'"
          @select="item.select"
        >
          {{ item.label }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
