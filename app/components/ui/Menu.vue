<script setup lang="ts">
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import { Ellipsis } from 'lucide-vue-next'

import type { MenuItem } from '~/utils/menu'

/** A "…" button with actions: the row menu in tables. */
defineProps<{ label: string; items: MenuItem[] }>()
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger :aria-label="label" class="relative z-10 grid size-10 place-items-center rounded-lg text-muted hover:bg-sheet hover:text-ink">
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
