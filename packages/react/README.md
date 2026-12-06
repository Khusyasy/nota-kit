# @nota-kit/react

React component and hook for [nota-kit](https://www.npmjs.com/package/nota-kit): read Indonesian receipts on the
user's device, no upload, works offline.

```bash
npm install @nota-kit/react
npx nota-kit assets public/nota-kit
```

```jsx
import { NotaCapture, useNotaCapture } from "@nota-kit/react";

<NotaCapture base="/nota-kit/" lang="id" onResult={r => save(r)} />     // ready-made UI

const { videoRef, state, shoot, retake, readFile } = useNotaCapture();     // headless: your own UI
```

Full docs, styling, speed headers and license: see the [nota-kit README](https://www.npmjs.com/package/nota-kit).
