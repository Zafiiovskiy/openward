<script setup lang="ts">
import { Minus, Plus } from 'lucide-vue-next'

/** A whole-number count with large − and + buttons; typing a number works too. */
const model = defineModel<number>({ required: true })
const { min = 1, max = 100, label } = defineProps<{ label: string; min?: number; max?: number }>()
const set = (value: number) => (model.value = Math.min(max, Math.max(min, Math.round(value) || min)))
</script>

<template>
  <div role="group" :aria-label="label" class="inline-grid h-12 w-fit grid-cols-[48px_64px_48px] self-start overflow-hidden rounded-lg border border-line-strong bg-paper">
    <button type="button" class="grid place-items-center bg-sheet hover:bg-bp-soft disabled:opacity-40" :disabled="model <= min" :aria-label="t('app.ui.stepper.less')" @click="set(model - 1)">
      <Minus :size="20" :stroke-width="2" aria-hidden="true" />
    </button>
    <input
      :value="model"
      inputmode="numeric"
      :aria-label="label"
      class="w-full border-x border-line text-center text-xl font-semibold tabular-nums"
      @change="set(Number(($event.target as HTMLInputElement).value))"
    >
    <button type="button" class="grid place-items-center bg-sheet hover:bg-bp-soft disabled:opacity-40" :disabled="model >= max" :aria-label="t('app.ui.stepper.more')" @click="set(model + 1)">
      <Plus :size="20" :stroke-width="2" aria-hidden="true" />
    </button>
  </div>
</template>
