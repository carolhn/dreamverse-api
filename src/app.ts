import express from "express";

export function createApp() {
  const app = express();

  app.use(express.json());

  app.get("/", (req, res) => {
    res.status(200).send("Hello, World!");
  });
  return app;
}
