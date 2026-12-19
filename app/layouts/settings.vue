<template>
  <div class="flex min-h-screen">
    <AppSidebar start-collapsed />
    <SettingsMenu />
    <main class="m-3 ml-0 min-w-0 flex-1 rounded-2xl border border-line bg-paper">
      <slot />
    </main>
  </div>
</template>
