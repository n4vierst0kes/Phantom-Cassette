<template>
  <svg class="brandmark" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="8" class="brandmark__bg" />
    <rect x="7" y="9" width="18" height="4" rx="2" class="brandmark__fg" />
    <rect x="7" y="15" width="18" height="8" rx="2.5" fill="none" class="brandmark__stroke" stroke-width="2" />
    <circle cx="12" cy="19" r="1.6" class="brandmark__dot" />
  </svg>
</template>

<style scoped>
.brandmark {
  width: 26px;
  height: 26px;
  flex-shrink: 0;
}
.brandmark__bg {
  fill: #15171c;
}
.brandmark__fg {
  fill: #fff;
}
.brandmark__stroke {
  stroke: #fff;
}
.brandmark__dot {
  fill: #338ced;
}
[data-theme='dark'] .brandmark__bg {
  fill: #f1f2f4;
}
[data-theme='dark'] .brandmark__fg {
  fill: #15171c;
}
[data-theme='dark'] .brandmark__stroke {
  stroke: #15171c;
}
</style>
