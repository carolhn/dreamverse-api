import { createApp } from "./app.js";

const PORT = 3333;

const app = createApp();

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
