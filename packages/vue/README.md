# @receipt-kit/vue

Vue 3 component and composable for [receipt-kit](https://www.npmjs.com/package/receipt-kit): read Indonesian receipts on the user's
device, no upload, works offline.

```bash
npm install @receipt-kit/vue
npx receipt-kit assets public/receipt-kit
```

```vue
<ReceiptCapture base="/receipt-kit/" lang="id" @result="save" />          <!-- ready-made UI -->
```

```js
import { useReceiptCapture } from "@receipt-kit/vue";

const { videoRef, state, shoot, retake, readFile } = useReceiptCapture();  <!-- headless: your own UI -->
```

Full docs, styling, speed headers and license: see the [receipt-kit README](https://www.npmjs.com/package/receipt-kit).
