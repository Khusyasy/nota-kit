# @receipt-kit/vue

Vue 3 component and composable for [receipt-kit](https://www.npmjs.com/package/receipt-kit): read Indonesian receipts on
the user's device, no upload, works offline.

```bash
npm install @receipt-kit/vue
npx receipt-kit assets public/receipt-kit
```

```vue
<script setup>
import { ReceiptCapture, useReceiptCapture } from "@receipt-kit/vue";
const save = r => console.log(r);
</script>

<template>
  <ReceiptCapture base="/receipt-kit/" lang="id" @result="save" />
</template>
```

Headless: `const { videoRef, state, shoot, retake, readFile } = useReceiptCapture()`, bind `ref="videoRef"` to your `<video>`.

Full docs, styling, speed headers and license: see the [receipt-kit README](https://www.npmjs.com/package/receipt-kit).
