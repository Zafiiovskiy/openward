<template>
  <div class="flex min-h-screen items-start justify-center px-4 py-16">
    <main class="w-full max-w-[460px] rounded-2xl border border-line bg-paper px-8 pt-8 pb-9">
      <div class="mb-6 flex items-center gap-2.5">
        <AppLogo />
        <span class="text-[22px] leading-7 font-semibold tracking-[-0.02em]">OpenWard</span>
      </div>
      <slot />
    </main>
  </div>
</template>
