import express from 'express';
import "dotenv/config";
import courseController from "./Controller/CourseController.js";

const PORT = process.env.PORT
const ADMIN_PATH = "/api/v1/admin";
const PUBLIC_PATH = "/api/v1/public";

const app = express();

app.use(PUBLIC_PATH + "/course", courseController)



app.listen(PORT, () => {
    console.log("1.. 2.. 3.. Estamos no ar!!");
})