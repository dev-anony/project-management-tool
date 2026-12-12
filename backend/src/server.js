import 'dotenv/config';
import express from "express";
import router from "./routes/router.js";
import connectDB from "./config/db.js";
import workspaceRouter from './routes/workspaceRouter.js';

import authRoutes from "./routes/authRouter.js";

const app = express();
const port = process.env.PORT || 5000;
const host = process.env.HOST || '127.0.0.1';
await connectDB();

app.use('/api/workspace', workspaceRouter);

//middleware to parse JSON bodies
app.use(express.json());

//authentication middleware
app.use("/api/auth", authRoutes);


app.use("/api", router);

app.listen(port, host, () => {
    console.log(`API listening on http://${host}:${port}`);
});
