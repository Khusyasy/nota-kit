# @receipt-kit/react

React component and hook for [receipt-kit](https://www.npmjs.com/package/receipt-kit): read Indonesian receipts on the user's
device, no upload, works offline.

```bash
npm install @receipt-kit/react
npx receipt-kit assets public/receipt-kit
```

```jsx
import { ReceiptCapture, useReceiptCapture } from "@receipt-kit/react";

<ReceiptCapture base="/receipt-kit/" lang="id" onResult={r => save(r)} />          // ready-made UI

const { videoRef, state, shoot, retake, readFile } = useReceiptCapture();      // headless: your own UI
```

Full docs, styling, speed headers and license: see the [receipt-kit README](https://www.npmjs.com/package/receipt-kit).
