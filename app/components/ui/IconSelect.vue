<script setup lang="ts" generic="T extends string">
import type { Component } from 'vue'
import { SelectContent, SelectItem, SelectItemIndicator, SelectItemText, SelectPortal, SelectRoot, SelectTrigger, SelectViewport } from 'reka-ui'
import { Check, ChevronDown } from 'lucide-vue-next'

export interface IconSelectOption<V extends string> {
  value: V
  label: string
  /** Muted words after the label, on the same line ("Українська" after "Як у відділенні"). */
  hint?: string
  /** A picture before the label: an image path (a flag, drawn 3:2) or an icon component. */
  icon?: string | Component
}

/**
 * A select whose options carry a picture, which a native select cannot draw: the language
 * pickers with their flags. Looks like UiSelect (same height, edge and arrow) and is driven the
 * same way from the keyboard. A `class` goes on the trigger box (width), everything else (id,
 * aria) on the trigger itself, so it sits inside UiField like any other control.
 */
defineOptions({ inheritAttrs: false })
const model = defineModel<T>({ required: true })
const { options } = defineProps<{ options: IconSelectOption<T>[]; disabled?: boolean }>()
const attrs = useAttrs()
const boxClass = computed(() => attrs['class'])
const triggerAttrs = computed(() => Object.fromEntries(Object.entries(attrs).filter(([key]) => key !== 'class')))
const current = computed(() => options.find((option) => option.value === model.value))
</script>

<template>
  <SelectRoot v-model="model" :disabled="disabled">
    <SelectTrigger
      v-bind="triggerAttrs"
      class="relative flex h-12 w-full min-w-0 items-center gap-3 rounded-lg border border-line-strong bg-paper pr-11 pl-3 text-left text-base font-semibold hover:border-ink disabled:opacity-60 data-[state=open]:border-ink"
      :class="boxClass"
    >
      <template v-if="current">
        <UiIconSelectPicture :icon="current.icon" />
        <span class="min-w-0 truncate">{{ current.label }}<span v-if="current.hint" class="font-normal text-muted"> · {{ current.hint }}</span></span>
      </template>
      <ChevronDown :size="20" :stroke-width="1.75" aria-hidden="true" class="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-muted" />
    </SelectTrigger>
    <SelectPortal>
      <SelectContent
        position="popper"
        :side-offset="4"
        class="z-50 max-h-(--reka-select-content-available-height) w-(--reka-select-trigger-width) min-w-56 overflow-hidden rounded-xl border border-line bg-paper p-1.5 shadow-sheet"
      >
        <SelectViewport>
          <SelectItem
            v-for="option in options"
            :key="option.value"
            :value="option.value"
            :title="option.hint ? `${option.label} · ${option.hint}` : option.label"
            class="relative flex min-h-11 cursor-pointer items-center gap-3 rounded-lg pr-10 pl-3 text-[15px] font-medium outline-none data-[highlighted]:bg-sheet data-[state=checked]:font-semibold"
          >
            <UiIconSelectPicture :icon="option.icon" />
            <SelectItemText class="shrink-0">{{ option.label }}</SelectItemText>
            <span v-if="option.hint" class="min-w-0 truncate text-muted">{{ option.hint }}</span>
            <SelectItemIndicator class="absolute right-3 text-bp">
              <Check :size="18" :stroke-width="2" aria-hidden="true" />
            </SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
