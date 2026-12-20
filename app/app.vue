<template>
  <svg width="0" height="0" aria-hidden="true" class="absolute">
    <defs>
      <pattern id="ow-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="8" height="8" fill="var(--ballpoint-soft)" />
        <path d="M0 0 V8" stroke="var(--ballpoint)" stroke-width="2" />
      </pattern>
    </defs>
  </svg>
  <AppDemoNotice />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <AppStationGuard />
  <AppConnection />
  <AppLive />
</template>
