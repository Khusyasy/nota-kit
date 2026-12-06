# @nota-kit/vue

Vue 3 component and composable for [nota-kit](https://www.npmjs.com/package/nota-kit): read Indonesian receipts on
the user's device, no upload, works offline.

```bash
npm install @nota-kit/vue
npx nota-kit assets public/nota-kit
```

```vue
<script setup>
import { NotaCapture, useNotaCapture } from "@nota-kit/vue";
const save = r => console.log(r);
</script>

<template>
  <NotaCapture base="/nota-kit/" lang="id" @result="save" />
</template>
```

Headless: `const { videoRef, state, shoot, retake, readFile } = useNotaCapture()`, bind `ref="videoRef"` to your `<video>`.

Full docs, styling, speed headers and license: see the [nota-kit README](https://www.npmjs.com/package/nota-kit).
